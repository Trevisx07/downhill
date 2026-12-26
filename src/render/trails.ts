import {
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicNodeMaterial,
  type Node,
} from 'three/webgpu';
import {
  Fn,
  attribute,
  cross,
  float,
  fract,
  fwidth,
  mix,
  positionGeometry,
  select,
  smoothstep,
  uniform,
  varying,
  vec2,
} from 'three/tsl';
import type { SceneColours } from './colours';
import type { HeightField } from './height-field';
import type { RacerMotion } from './racer-motion';
import { FLOATS_PER_VECTOR, TrailBuffer } from './trail-buffer';

const SLOTS_PER_RACER = 3000;
const PLAYER_HALF_WIDTH = 0.032;
const GHOST_HALF_WIDTH = 0.022;
const LIFT = 0.022;
/** Width of the dark casing on each side of a line, in half widths. */
const CASING = 0.55;
/** Pattern lengths in half widths. */
const DOT_SPACING = 4.2;
const DASH_SPACING = 11;
const DASH_LENGTH = 5;
/** A dash and then a dot. */
const MIXED_SPACING = 14;

/** Track numbers, counted from 1 as in the trail buffer. Later tracks are drawn on top. */
const RIVAL = 1;
const MOMENTUM = 3;
const SGD = 4;
const PLAYER = 5;

/**
 * All trails in two draw calls: every dark casing first, then every line. This is how printed
 * maps draw roads, and it keeps a trail readable where it crosses itself or another one. Each
 * piece is an instance of a flat quad laid on the ground, and the shader cuts it into a
 * rounded line, dashes or dots.
 */
export class Trails {
  readonly group = new Group();
  readonly #geometry = new InstancedBufferGeometry();
  readonly #materials: readonly MeshBasicNodeMaterial[];
  readonly #sizeFactor = uniform(1);
  readonly #buffer: TrailBuffer;
  readonly #attributes: readonly InstancedBufferAttribute[];
  /** Upload ranges in numbers, kept so that no frame has to create them. */
  readonly #uploads: readonly { start: number; count: number }[];

  constructor(colours: SceneColours, racerCount: number) {
    this.#buffer = new TrailBuffer(racerCount, SLOTS_PER_RACER);
    this.#uploads = this.#buffer.changes.map(() => ({ start: 0, count: 0 }));

    const geometry = this.#geometry;
    geometry.setAttribute(
      'position',
      new Float32BufferAttribute([0, -1, 0, 1, -1, 0, 0, 1, 0, 1, 1, 0], 3),
    );
    geometry.setIndex([0, 1, 2, 1, 3, 2]);
    const { starts, ends, normals } = this.#buffer;
    this.#attributes = [starts, ends, normals].map((values) => {
      const instanced = new InstancedBufferAttribute(values, FLOATS_PER_VECTOR);
      instanced.setUsage(DynamicDrawUsage);
      return instanced;
    });
    geometry.setAttribute('trailStart', this.#attributes[0]);
    geometry.setAttribute('trailEnd', this.#attributes[1]);
    geometry.setAttribute('trailNormal', this.#attributes[2]);
    geometry.instanceCount = racerCount * SLOTS_PER_RACER;

    this.#materials = [
      createTrailMaterial(colours, this.#sizeFactor, true),
      createTrailMaterial(colours, this.#sizeFactor, false),
    ];
    this.#materials.forEach((material, i) => {
      const mesh = new Mesh(geometry, material);
      mesh.frustumCulled = false;
      // Below 0, so the see-through ghosts are always drawn over the trails.
      mesh.renderOrder = i - this.#materials.length;
      this.group.add(mesh);
    });
  }

  restart(motions: readonly RacerMotion[], field: HeightField): void {
    this.#buffer.changes.forEach((_, track) => {
      this.#buffer.clear(track);
    });
    motions.forEach(({ position }, i) => {
      this.#buffer.restart(this.#trackOf(i), position.x, position.z, field);
    });
  }

  /** Passes a trail through the point where a simulation step ended. */
  addStep(racer: number, { lastStepPosition }: RacerMotion, field: HeightField): void {
    this.#buffer.moveTo(this.#trackOf(racer), lastStepPosition.x, lastStepPosition.z, field);
  }

  /**
   * Brings every trail up to its racer and sends the changed pieces to the GPU. `sizeFactor`
   * widens the trails along with the balls.
   */
  update(motions: readonly RacerMotion[], field: HeightField, sizeFactor: number): void {
    this.#sizeFactor.value = sizeFactor;
    for (let i = 0; i < motions.length; i++) {
      const { position, isOnSurface } = motions[i];
      if (isOnSurface) this.#buffer.moveTo(this.#trackOf(i), position.x, position.z, field);
    }
    for (let track = 0; track < this.#uploads.length; track++) {
      const change = this.#buffer.changes[track];
      if (change.count === 0) continue;
      const upload = this.#uploads[track];
      upload.start = change.start * FLOATS_PER_VECTOR;
      upload.count = change.count * FLOATS_PER_VECTOR;
      change.count = 0;
      for (const instanced of this.#attributes) {
        instanced.updateRanges.push(upload);
        instanced.needsUpdate = true;
      }
    }
  }

  dispose(): void {
    this.#geometry.dispose();
    for (const material of this.#materials) material.dispose();
  }

  /** Racer 0 is the player, whose trail goes last so that it lies on top. */
  #trackOf(racer: number): number {
    return this.#buffer.changes.length - 1 - racer;
  }
}

function createTrailMaterial(
  colours: SceneColours,
  sizeFactor: Node<'float'>,
  isCasing: boolean,
): MeshBasicNodeMaterial {
  const start = attribute<'vec4'>('trailStart', 'vec4');
  const end = attribute<'vec4'>('trailEnd', 'vec4');
  const normal = attribute<'vec4'>('trailNormal', 'vec4').xyz;
  const track = varying(end.w);
  const reach = isCasing ? 1 + CASING : 1;
  const halfWidth = varying(
    select(end.w.equal(PLAYER), PLAYER_HALF_WIDTH, GHOST_HALF_WIDTH)
      .mul(end.w.min(1))
      .mul(sizeFactor),
  );
  const path = end.xyz.sub(start.xyz);
  const length = varying(path.length());
  const quadHalfWidth = halfWidth.mul(reach);
  const along = varying(mix(quadHalfWidth.negate(), length.add(quadHalfWidth), positionGeometry.x));
  const across = varying(positionGeometry.y.mul(quadHalfWidth));
  const travelled = varying(start.w);

  const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
  material.positionNode = Fn(() => {
    const direction = path.div(path.length().max(1e-5));
    const sideways = cross(normal, direction);
    return start.xyz.add(direction.mul(along)).add(sideways.mul(across)).add(normal.mul(LIFT));
  })();

  // Distances from the middle, measured in half widths so every pattern scales together.
  const beyondEnds = along.sub(along.clamp(0, length));
  const cap = vec2(beyondEnds, across).length().div(halfWidth);
  const travel = travelled.add(along).div(halfWidth);
  const acrossShare = across.div(halfWidth);
  const solid = acrossShare.abs();
  const dots = vec2(offsetInPattern(travel, DOT_SPACING), acrossShare).length();
  const drawDashes = (spacing: number) =>
    vec2(
      offsetInPattern(travel, spacing)
        .abs()
        .sub(DASH_LENGTH / 2)
        .max(0),
      acrossShare,
    ).length();
  const dotsBetween = vec2(
    offsetInPattern(travel.add(MIXED_SPACING / 2), MIXED_SPACING),
    acrossShare,
  ).length();
  const mixed = drawDashes(MIXED_SPACING).min(dotsBetween);
  const pattern = select(
    track.sub(SGD).abs().lessThan(0.5),
    dots,
    select(
      track.sub(MOMENTUM).abs().lessThan(0.5),
      drawDashes(DASH_SPACING),
      select(track.sub(RIVAL).abs().lessThan(0.5), mixed, solid),
    ),
  );
  const distance = pattern.max(cap);
  const softness = fwidth(across).div(halfWidth).max(0.02);

  const line = select(
    track.greaterThan(PLAYER - 0.5),
    uniform(colours.gold),
    uniform(colours.snow),
  );
  material.colorNode = isCasing ? uniform(colours.slate) : line;
  material.opacityNode = smoothstep(float(reach), float(reach).sub(softness), distance);
  return material;
}

/** Signed distance to the middle of the nearest repeat of a pattern. */
function offsetInPattern(travel: Node<'float'>, spacing: number) {
  return fract(travel.div(spacing)).sub(0.5).mul(spacing);
}
