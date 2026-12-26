import {
  CanvasTexture,
  Sprite,
  SpriteNodeMaterial,
  SRGBColorSpace,
  Vector3,
  Vector4,
  type Camera,
} from 'three/webgpu';
import { float, instanceIndex, select, texture, uniform, uniformArray, uv, vec2 } from 'three/tsl';
import type { Palette } from '../styles/palette';
import { type ScreenLabel, stackLabels } from './label-stacking';
import type { RacerMotion } from './racer-motion';

/**
 * In racer order, then the one for a replay in place of the player. Each ghost label repeats
 * its trail pattern, given as canvas line dashes.
 */
const LABELS = [
  { text: 'You', dashes: null },
  { text: 'SGD', dashes: [0.1, 9] },
  { text: 'Momentum', dashes: [13, 11] },
  { text: 'Adam', dashes: [] },
  { text: 'Shared run', dashes: [13, 11, 0.1, 11] },
  { text: 'Shared run', dashes: null },
] as const;
const REPLAY_ROW = LABELS.length - 1;
const MOST_RACERS = LABELS.length - 1;

const CELL_WIDTH = 256;
const CELL_HEIGHT = 88;
const HEIGHT_ON_SCREEN = 28;
const GAP_IN_HEIGHTS = 0.35;
/** Extra room under the player's ball, which hangs a little below its contact point. */
const BALL_MARGIN = 0.6;

/** Name tags that face the camera, keep their size on screen and never cover each other. */
export class RacerLabels {
  readonly sprite: Sprite;
  readonly #material: SpriteNodeMaterial;
  readonly #texture: CanvasTexture;
  /** Position of each label, then its visibility. */
  readonly #places = Array.from({ length: MOST_RACERS }, () => new Vector4());
  readonly #height = uniform(0.02);
  readonly #playerRow = uniform(0);
  /** Width of every label, in label heights. */
  readonly #widths: readonly number[];
  #screen: readonly ScreenLabel[] = [];
  #lifts: number[] = [];
  readonly #projected = new Vector3();
  readonly #cameraUp = new Vector3();
  readonly #anchor = new Vector3();

  constructor(palette: Palette) {
    const { canvas, widths } = drawLabels(palette);
    this.#widths = widths.map((width) => width / CELL_HEIGHT);
    this.#texture = new CanvasTexture(canvas);
    this.#texture.colorSpace = SRGBColorSpace;

    this.#material = new SpriteNodeMaterial({ depthTest: false, depthWrite: false, fog: false });
    this.#material.sizeAttenuation = false;
    const place = uniformArray<'vec4'>(this.#places, 'vec4').element(instanceIndex);
    this.#material.positionNode = place.xyz;
    this.#material.scaleNode = vec2(CELL_WIDTH / CELL_HEIGHT, 1)
      .mul(this.#height)
      .mul(place.w.sign());
    const label = select(instanceIndex.equal(0), this.#playerRow, float(instanceIndex));
    const row = float(LABELS.length - 1).sub(label);
    const cell = vec2(uv().x, uv().y.add(row).div(LABELS.length));
    const sample = texture(this.#texture, cell);
    this.#material.colorNode = sample.rgb;
    this.#material.opacityNode = sample.a.mul(place.w);

    this.sprite = new Sprite(this.#material);
    this.sprite.center.set(0.5, 0);
    this.sprite.frustumCulled = false;
    this.sprite.renderOrder = 1;
  }

  /** Call when a race starts. A replay shows its racer in place of the player. */
  showRacers(count: number, isReplay: boolean): void {
    this.sprite.count = count;
    this.#playerRow.value = isReplay ? REPLAY_ROW : 0;
    this.#lifts = new Array<number>(count).fill(0);
    this.#screen = this.#lifts.map((_, i) => ({
      x: 0,
      y: 0,
      width: this.#widths[i === 0 ? this.#playerRow.value : i],
    }));
  }

  /** Keeps labels the same size in CSS pixels on every screen. */
  setViewport(heightInPixels: number, verticalFieldOfView: number): void {
    const viewHeight = 2 * Math.tan((verticalFieldOfView * Math.PI) / 360);
    this.#height.value = (HEIGHT_ON_SCREEN / heightInPixels) * viewHeight;
  }

  update(
    motions: readonly RacerMotion[],
    ballTops: readonly number[],
    camera: Camera,
    aspect: number,
  ): void {
    if (motions.length === 0) return;
    const height = this.#height.value;
    const unitsPerLabel = height * camera.projectionMatrix.elements[5];
    for (let i = 0; i < motions.length; i++) {
      this.#projected.copy(motions[i].position);
      this.#projected.y += ballTops[i];
      this.#projected.project(camera);
      this.#screen[i].x = (this.#projected.x * aspect) / unitsPerLabel;
      this.#screen[i].y = this.#projected.y / unitsPerLabel;
    }
    this.#projected.copy(motions[0].position).project(camera);
    const ballSize = this.#screen[0].y - this.#projected.y / unitsPerLabel;
    stackLabels(this.#screen, this.#lifts, Math.max(0, ballSize) + BALL_MARGIN);

    // Lifting along the camera's own up keeps the spacing right from any viewing angle.
    this.#cameraUp.setFromMatrixColumn(camera.matrixWorld, 1);
    for (let i = 0; i < motions.length; i++) {
      const { position, visibility } = motions[i];
      this.#anchor.copy(position);
      this.#anchor.y += ballTops[i];
      const depth = -this.#projected.copy(this.#anchor).applyMatrix4(camera.matrixWorldInverse).z;
      const lift = (this.#lifts[i] + GAP_IN_HEIGHTS) * height * depth;
      this.#anchor.addScaledVector(this.#cameraUp, lift);
      this.#places[i].set(this.#anchor.x, this.#anchor.y, this.#anchor.z, visibility);
    }
  }

  dispose(): void {
    this.#texture.dispose();
    this.#material.dispose();
  }
}

/** Draws every label into one picture, and returns the width of each in its pixels. */
function drawLabels(palette: Palette): { canvas: HTMLCanvasElement; widths: number[] } {
  const canvas = document.createElement('canvas');
  canvas.width = CELL_WIDTH;
  canvas.height = CELL_HEIGHT * LABELS.length;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('This browser cannot draw labels');
  context.font = `700 46px ${palette.headingFont}`;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.lineCap = 'round';

  const widths = LABELS.map(({ text }) => context.measureText(text).width + 36);
  LABELS.forEach(({ text, dashes }, i) => {
    const middle = CELL_WIDTH / 2;
    const top = i * CELL_HEIGHT;
    const width = widths[i];
    const isPlayer = dashes === null;

    context.fillStyle = isPlayer ? palette.gold : palette.slate;
    context.beginPath();
    context.roundRect(middle - width / 2, top + 4, width, CELL_HEIGHT - 8, 12);
    context.fill();
    context.fillStyle = isPlayer ? palette.slate : palette.snow;
    context.fillText(text, middle, top + (isPlayer ? 47 : 38));
    if (isPlayer) return;

    context.strokeStyle = palette.snow;
    context.lineWidth = 6;
    context.setLineDash([...dashes]);
    context.beginPath();
    context.moveTo(middle - width / 2 + 20, top + 69);
    context.lineTo(middle + width / 2 - 20, top + 69);
    context.stroke();
  });
  return { canvas, widths };
}
