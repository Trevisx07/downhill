import { PerspectiveCamera, Scene, Vector3, type WebGPURenderer } from 'three/webgpu';
import type { Race } from '../core/race/race';
import type { Palette } from '../styles/palette';
import { Atmosphere } from './atmosphere';
import { Beacons } from './beacons';
import { connectCameraInput } from './camera-input';
import { type CameraMode, CameraRig, VERTICAL_FIELD_OF_VIEW } from './camera-rig';
import { createSceneColours } from './colours';
import { HeightField } from './height-field';
import { RacerLabels } from './labels';
import type { TerrainShape } from './level-terrain';
import { QUALITY_SETTINGS, QualityGovernor, type QualityLevel } from './quality';
import { RacerMotion } from './racer-motion';
import { GHOST_RADIUS, PLAYER_RADIUS, RacerBalls } from './racers';
import {
  type BackendChoice,
  type BackendName,
  createRenderer,
  getBackendName,
  watchForGraphicsLoss,
} from './renderer';
import { Terrain } from './terrain';
import { Trails } from './trails';

/** The player, three ghosts and a shared run. */
const MOST_RACERS = 5;
/** Camera distance beyond which the balls start to grow, so they stay easy to spot. */
const FULL_SIZE_DISTANCE = 7;
const LARGEST_SIZE_FACTOR = 2;

export interface SceneOptions {
  readonly backend: BackendChoice;
  readonly palette: Palette;
  readonly prefersReducedMotion: boolean;
  readonly onGraphicsLost: () => void;
}

export interface SceneStats {
  readonly backend: BackendName;
  readonly quality: QualityLevel;
  readonly drawCalls: number;
}

export interface LoadOptions {
  readonly withSweep: boolean;
  /** Labels the first racer as a shared run. */
  readonly isReplay: boolean;
  readonly grows: boolean;
}

/** Space in CSS pixels that the interface covers on each side. */
export interface CoveredSpace {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

/** Draws a race. It reads the race state and never changes it. */
export class RaceScene {
  readonly #canvas: HTMLCanvasElement;
  readonly #renderer: WebGPURenderer;
  readonly #scene = new Scene();
  readonly #camera = new PerspectiveCamera(VERTICAL_FIELD_OF_VIEW, 1, 0.1, 200);
  readonly #rig: CameraRig;
  readonly #terrain: Terrain;
  readonly #beacons: Beacons;
  readonly #balls: RacerBalls;
  readonly #trails: Trails;
  readonly #labels: RacerLabels;
  readonly #atmosphere: Atmosphere;
  readonly #quality = new QualityGovernor();
  readonly #allMotions = Array.from({ length: MOST_RACERS }, () => new RacerMotion());
  /** One for every racer of this race. Empty while there is only ground to see. */
  #motions: readonly RacerMotion[] = [];
  readonly #ballTops = new Array<number>(MOST_RACERS).fill(0);
  readonly #centre = new Vector3();
  readonly #still = new Vector3();
  readonly #prefersReducedMotion: boolean;
  readonly #disconnectInput: () => void;
  #shape: TerrainShape | null = null;
  #field: HeightField | null = null;
  #cameraMode: CameraMode | null = null;
  #isDisposed = false;
  #covered: CoveredSpace = { left: 0, right: 0, top: 0, bottom: 0 };

  private constructor(canvas: HTMLCanvasElement, renderer: WebGPURenderer, options: SceneOptions) {
    const { palette, prefersReducedMotion, onGraphicsLost } = options;
    this.#canvas = canvas;
    this.#renderer = renderer;
    this.#prefersReducedMotion = prefersReducedMotion;
    watchForGraphicsLoss(renderer, () => {
      if (this.#isDisposed) return;
      void renderer.setAnimationLoop(null);
      onGraphicsLost();
    });

    const colours = createSceneColours(palette);
    this.#rig = new CameraRig(prefersReducedMotion);
    this.#terrain = new Terrain(colours, MOST_RACERS);
    this.#beacons = new Beacons(colours);
    this.#balls = new RacerBalls(colours, MOST_RACERS);
    this.#trails = new Trails(colours, MOST_RACERS);
    this.#labels = new RacerLabels(palette);
    this.#atmosphere = new Atmosphere(this.#scene, colours);
    this.#scene.add(
      this.#terrain.mesh,
      this.#beacons.mesh,
      this.#trails.group,
      this.#balls.group,
      this.#labels.sprite,
    );
    this.#disconnectInput = connectCameraInput(canvas, this.#rig);
    this.resize();
  }

  static async create(canvas: HTMLCanvasElement, options: SceneOptions): Promise<RaceScene> {
    return new RaceScene(canvas, await createRenderer(canvas, options.backend), options);
  }

  get stats(): SceneStats {
    return {
      backend: getBackendName(this.#renderer),
      quality: this.#quality.level,
      drawCalls: this.#renderer.info.render.drawCalls,
    };
  }

  /** True during the opening sweep, when the race should wait. */
  get isSweeping(): boolean {
    return this.#rig.isSweeping;
  }

  /** Shows a new race. Racers start at rest on the ground. */
  load(race: Race, shape: TerrainShape, { withSweep, isReplay, grows }: LoadOptions): void {
    const field = this.#showTerrain(shape, grows);
    this.#beacons.show(race.level.surface.minima, field);
    this.#motions = this.#allMotions.slice(0, race.racers.length);
    this.#motions.forEach((motion, i) => {
      motion.reset(race.racers[i], field);
    });
    this.#balls.reset();
    this.#labels.showRacers(this.#motions.length, isReplay);
    this.#trails.restart(this.#motions, field);
    this.#showLabels();
    this.#rig.start(this.#motions[0].position, field, withSweep);
  }

  /** Shows ground without a race. When it grows, it rises out of the ground before it. */
  showGround(shape: TerrainShape, grows: boolean): void {
    const field = this.#showTerrain(shape, grows);
    this.#beacons.show([], field);
    this.#motions = [];
    this.#trails.restart([], field);
    this.#showLabels();
    this.#allMotions.forEach((_, i) => {
      this.#terrain.setContactShadow(i, this.#centre, 1, 0);
    });
  }

  /** Call after every simulation step. */
  showStep(race: Race): void {
    const field = this.#field;
    if (!field) return;
    const { racers } = race;
    for (let i = 0; i < racers.length; i++) {
      this.#motions[i].step(racers[i], field);
      this.#trails.addStep(i, this.#motions[i], field);
    }
  }

  /** Draws one frame. `progress` is the share of the way to the next simulation step. */
  draw(progress: number, elapsedSeconds: number): void {
    const field = this.#field;
    if (!field) return;
    if (this.#quality.addFrame(elapsedSeconds * 1000)) this.resize();
    for (const motion of this.#motions) motion.update(progress, elapsedSeconds, field);

    if (this.#terrain.isGrowing) {
      this.#terrain.update(elapsedSeconds);
      this.#atmosphere.refreshShadow();
    }

    this.#moveCamera(elapsedSeconds, field);
    this.#camera.position.copy(this.#rig.position);
    this.#camera.lookAt(this.#rig.target);
    this.#camera.updateMatrixWorld();

    const distance = this.#camera.position.distanceTo(this.#rig.target);
    this.#atmosphere.setViewDistance(distance);
    const sizeFactor = Math.min(LARGEST_SIZE_FACTOR, Math.max(1, distance / FULL_SIZE_DISTANCE));
    this.#updateRacers(field, sizeFactor);
    this.#trails.update(this.#motions, field, sizeFactor);
    this.#labels.update(this.#motions, this.#ballTops, this.#camera, this.#camera.aspect);
    if (!this.#prefersReducedMotion) this.#atmosphere.update(elapsedSeconds);
    this.#renderer.render(this.#scene, this.#camera);
  }

  setCameraMode(mode: CameraMode): void {
    this.#cameraMode = mode;
    this.#rig.setMode(mode);
    this.#showLabels();
  }

  skipSweep(): void {
    this.#rig.skipSweep();
  }

  /** Tells the camera which part of the canvas the interface covers. */
  setCoveredSpace(covered: CoveredSpace): void {
    this.#covered = covered;
    this.resize();
  }

  resize(): void {
    const { clientWidth: width, clientHeight: height } = this.#canvas;
    if (width === 0 || height === 0) return;
    const { resolution, highestPixelRatio, snowflakes } = QUALITY_SETTINGS[this.#quality.level];
    this.#renderer.setPixelRatio(Math.min(devicePixelRatio, highestPixelRatio) * resolution);
    this.#renderer.setSize(width, height, false);
    this.#atmosphere.setSnowflakes(snowflakes);

    const { left, right, top, bottom } = this.#covered;
    const freeHeight = Math.max(1, height - top - bottom);
    this.#rig.setFreeSpace(Math.max(1, width - left - right) / freeHeight, freeHeight / height);
    this.#camera.aspect = width / height;
    this.#camera.setViewOffset(
      width,
      height,
      (right - left) / 2,
      (bottom - top) / 2,
      width,
      height,
    );
    this.#labels.setViewport(height, VERTICAL_FIELD_OF_VIEW);
  }

  /** Starts or stops calling back once per screen frame. */
  setFrameLoop(onFrame: ((time: number) => void) | null): void {
    void this.#renderer.setAnimationLoop(onFrame);
  }

  async dispose(): Promise<void> {
    this.#isDisposed = true;
    this.#disconnectInput();
    this.#terrain.dispose();
    this.#beacons.dispose();
    this.#balls.dispose();
    this.#trails.dispose();
    this.#labels.dispose();
    this.#atmosphere.dispose();
    await this.#renderer.dispose();
  }

  /** Building a mesh takes time, so ground that is already there stays. */
  #showTerrain(shape: TerrainShape, grows: boolean): HeightField {
    if (this.#field && this.#shape === shape) return this.#field;
    const field = new HeightField(shape);
    this.#shape = shape;
    this.#field = field;
    this.#terrain.show(field, grows);
    this.#atmosphere.refreshShadow();
    return field;
  }

  #showLabels(): void {
    const hasRacers = this.#motions.length > 0;
    this.#labels.sprite.visible = hasRacers && this.#cameraMode !== 'showcase';
  }

  #moveCamera(elapsedSeconds: number, field: HeightField): void {
    const player = this.#motions.at(0);
    if (!player) {
      this.#rig.update(elapsedSeconds, this.#centre, this.#still, field);
      return;
    }
    // After an escape the camera stays at the edge instead of diving after the ball.
    const focus = player.isOnSurface ? player.position : player.lastStepPosition;
    this.#rig.update(elapsedSeconds, focus, player.movement, field);
  }

  #updateRacers(field: HeightField, sizeFactor: number): void {
    this.#balls.update(this.#motions, field, sizeFactor);
    for (let i = 0; i < this.#motions.length; i++) {
      const { position, isOnSurface } = this.#motions[i];
      const radius = (i === 0 ? PLAYER_RADIUS : GHOST_RADIUS) * sizeFactor;
      this.#ballTops[i] = 2 * radius;
      this.#terrain.setContactShadow(i, position, radius * 1.5, isOnSurface ? 0.7 : 0);
    }
  }
}
