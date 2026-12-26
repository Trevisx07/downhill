import {
  BufferGeometry,
  Mesh,
  MeshLambertNodeMaterial,
  type Node,
  Vector3,
  Vector4,
} from 'three/webgpu';
import {
  attribute,
  float,
  fract,
  fwidth,
  luminance,
  mix,
  normalLocal,
  positionLocal,
  positionWorld,
  select,
  smoothstep,
  transformNormalToView,
  uniform,
  uniformArray,
  varying,
  vec3,
} from 'three/tsl';
import type { SceneColours } from './colours';
import { HeightField } from './height-field';
import { createTerrainGeometry } from './terrain-geometry';

const CONTOURS_TO_PEAK = 20;
/** Every fifth line is heavier, as on a printed trail map. */
const LINES_PER_HEAVY_LINE = 5;
const MIDDLE_SATURATION = 0.4;
const GROWTH_SECONDS = 0.8;

/**
 * The terrain block. Its material is made once, and each level swaps the geometry. New ground
 * can grow out of the old, and the shader blends their heights and slopes.
 */
export class Terrain {
  readonly mesh: Mesh<BufferGeometry, MeshLambertNodeMaterial>;
  readonly #peakHeight = uniform(1);
  /** From 0 for the ground before to 1 for the ground of `#field`. */
  readonly #growth = uniform(1);
  /** 0 for flat ground that nobody has measured, which has no height colours. */
  readonly #isKnown = uniform(1);
  /** Ground that has not been measured yet is flat, and shows as bare slate. */
  #isMeasured = true;
  #wasKnown = true;
  #growthSeconds = GROWTH_SECONDS;
  #field: HeightField | null = null;
  /** One contact shadow per racer: x, z, radius and strength. */
  readonly #shadows: readonly Vector4[];

  constructor(colours: SceneColours, racerCount: number) {
    this.#shadows = Array.from({ length: racerCount }, () => new Vector4(0, 0, 1, 0));
    const material = new MeshLambertNodeMaterial();
    this.#growGround(material);
    material.colorNode = this.#createColour(colours);
    this.mesh = new Mesh(new BufferGeometry(), material);
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
  }

  get isGrowing(): boolean {
    return this.#growthSeconds < GROWTH_SECONDS;
  }

  show(field: HeightField, grows: boolean): void {
    const before = grows ? this.#findVisibleGround() : null;
    this.mesh.geometry.dispose();
    this.mesh.geometry = createTerrainGeometry(field, before);
    this.#field = field;
    this.#peakHeight.value = field.peakHeight;
    this.#growthSeconds = before ? 0 : GROWTH_SECONDS;
    this.#wasKnown = before !== null && isMeasured(before);
    this.#isMeasured = isMeasured(field);
    this.update(0);
  }

  update(elapsedSeconds: number): void {
    this.#growthSeconds = Math.min(GROWTH_SECONDS, this.#growthSeconds + elapsedSeconds);
    this.#growth.value = 1 - (1 - this.#growthSeconds / GROWTH_SECONDS) ** 3;
    // The first ground takes on its colours while it rises out of the slate.
    const share = this.#wasKnown ? 1 : this.#growth.value;
    this.#isKnown.value = this.#isMeasured ? share : 0;
  }

  setContactShadow(racer: number, position: Vector3, radius: number, strength: number): void {
    this.#shadows[racer].set(position.x, position.z, radius, strength);
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }

  /** The ground as it looks now, which is a mix while it still grows. */
  #findVisibleGround(): HeightField | null {
    const field = this.#field;
    if (!field || !this.isGrowing) return field;
    const before = this.mesh.geometry.getAttribute('before');
    const growth = this.#growth.value;
    return field.withHeights((height, i) => before.getX(i) + growth * (height - before.getX(i)));
  }

  #growGround(material: MeshLambertNodeMaterial): void {
    const before = attribute<'vec3'>('before', 'vec3');
    const { x, y, z } = positionLocal;
    material.positionNode = vec3(x, mix(before.x, y, this.#growth), z);
    // Slopes add up like heights do, but normals do not.
    const slope = mix(
      before.yz,
      normalLocal.xz.div(normalLocal.y.max(1e-4)).negate(),
      this.#growth,
    );
    const surface = vec3(slope.x.negate(), 1, slope.y.negate());
    const isSide = attribute<'float'>('side', 'float').greaterThan(0.5);
    material.normalNode = varying(
      transformNormalToView(select(isSide, normalLocal, surface).normalize()),
    ).normalize();
  }

  #createColour(colours: SceneColours) {
    const teal = uniform(colours.teal);
    const gold = uniform(colours.gold);
    const magma = uniform(colours.magma);
    const slate = uniform(colours.slate);
    const side = attribute<'float'>('side', 'float');
    const height = positionWorld.y.div(this.#peakHeight);

    const lowToMiddle = blendVividly(teal, gold, smoothstep(0.12, 0.42, height));
    const ground = mix(lowToMiddle, magma, smoothstep(0.5, 0.9, height));
    const cut = slate.mul(9);
    const base = mix(ground, cut, side.max(this.#isKnown.oneMinus()));

    const level = height.mul(CONTOURS_TO_PEAK).add(0.5);
    const fine = contourLine(level, 1.1).mul(0.34);
    const heavy = contourLine(level.sub(0.5).div(LINES_PER_HEAVY_LINE).add(0.5), 1.7).mul(0.6);
    // The cut sides carry only the heavy lines, like layers of rock.
    const lines = mix(fine.max(heavy), heavy, side);
    const lined = mix(base, slate, lines);

    return vec3(lined.mul(this.#createContactShade()));
  }

  #createContactShade(): Node<'float'> {
    const shadows = uniformArray<'vec4'>([...this.#shadows], 'vec4');
    let shade: Node<'float'> = float(1);
    for (let i = 0; i < this.#shadows.length; i++) {
      const shadow = shadows.element(i);
      const distance = positionWorld.xz.sub(shadow.xy).length().div(shadow.z);
      shade = shade.mul(smoothstep(1, 0.25, distance).mul(shadow.w).oneMinus());
    }
    return shade;
  }
}

function isMeasured({ heights }: HeightField): boolean {
  return heights.some((height) => height > 0);
}

/** Teal and gold are near opposites, so a plain blend turns grey halfway. This keeps it green. */
function blendVividly(from: Node<'color'>, to: Node<'color'>, share: Node<'float'>): Node<'vec3'> {
  const blend = mix(from, to, share);
  const boost = share.mul(share.oneMinus()).mul(4 * MIDDLE_SATURATION);
  return mix(vec3(luminance(blend)), blend, boost.add(1)).max(0);
}

/**
 * Covers a line of fixed screen width wherever `level` crosses a half, and fades out before
 * lines get closer together than a few pixels.
 */
function contourLine(level: Node<'float'>, widthInPixels: number): Node<'float'> {
  const levelsPerPixel = fwidth(level).max(1e-5);
  const pixelsAway = fract(level).sub(0.5).abs().div(levelsPerPixel);
  const line = smoothstep(widthInPixels / 2 + 0.7, widthInPixels / 2 - 0.3, pixelsAway);
  return line.mul(smoothstep(0.45, 0.18, levelsPerPixel));
}
