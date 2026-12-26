import {
  GreaterDepth,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicNodeMaterial,
  MeshLambertNodeMaterial,
  Quaternion,
  SphereGeometry,
  Vector3,
} from 'three/webgpu';
import {
  mix,
  normalView,
  positionGeometry,
  positionViewDirection,
  smoothstep,
  uniform,
} from 'three/tsl';
import type { SceneColours } from './colours';
import type { HeightField } from './height-field';
import type { RacerMotion } from './racer-motion';

export const PLAYER_RADIUS = 0.15;
export const GHOST_RADIUS = 0.1;
const GHOST_OPACITY = 0.82;

/** The balls. Racer 0 is the player, and the ghosts share one instanced mesh. */
export class RacerBalls {
  readonly group = new Group();
  readonly #geometry = new SphereGeometry(1, 40, 28);
  readonly #player: Mesh<SphereGeometry, MeshLambertNodeMaterial>;
  /** Shows the outline of the player's ball through any ridge in front of it. */
  readonly #hiddenPlayer: Mesh<SphereGeometry, MeshBasicNodeMaterial>;
  readonly #ghosts: InstancedMesh<SphereGeometry, MeshLambertNodeMaterial>;
  readonly #rolls: readonly Quaternion[];
  readonly #normal = new Vector3();
  readonly #axis = new Vector3();
  readonly #centre = new Vector3();
  readonly #turn = new Quaternion();
  readonly #matrix = new Matrix4();
  readonly #scale = new Vector3();

  constructor(colours: SceneColours, racerCount: number) {
    this.#rolls = Array.from({ length: racerCount }, () => new Quaternion());
    this.#player = new Mesh(this.#geometry, createPlayerMaterial(colours));
    this.#hiddenPlayer = new Mesh(this.#geometry, createHiddenPlayerMaterial(colours));
    this.#player.add(this.#hiddenPlayer);
    this.#ghosts = new InstancedMesh(this.#geometry, createGhostMaterial(colours), racerCount - 1);
    this.#ghosts.frustumCulled = false;
    this.group.add(this.#player, this.#ghosts);
  }

  reset(): void {
    for (const roll of this.#rolls) roll.identity();
  }

  /** `sizeFactor` enlarges the balls a little when the camera is far away. */
  update(motions: readonly RacerMotion[], field: HeightField, sizeFactor: number): void {
    this.group.visible = motions.length > 0;
    this.#ghosts.count = Math.max(0, motions.length - 1);
    for (let i = 0; i < motions.length; i++) {
      const motion = motions[i];
      const radius = (i === 0 ? PLAYER_RADIUS : GHOST_RADIUS) * sizeFactor;
      const { position, movement } = motion;
      field.normalAt(position.x, position.z, this.#normal);

      const distance = movement.length();
      if (distance > 0) {
        this.#axis.crossVectors(this.#normal, movement).normalize();
        this.#turn.setFromAxisAngle(this.#axis, distance / radius);
        this.#rolls[i].premultiply(this.#turn);
      }

      // Resting on the slope means the centre is one radius away along the ground normal.
      this.#centre.copy(position).addScaledVector(this.#normal, radius);
      this.#scale.setScalar(radius * motion.visibility);
      this.#matrix.compose(this.#centre, this.#rolls[i], this.#scale);
      if (i === 0)
        this.#matrix.decompose(this.#player.position, this.#player.quaternion, this.#player.scale);
      else this.#ghosts.setMatrixAt(i - 1, this.#matrix);
    }
    this.#ghosts.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.#geometry.dispose();
    this.#player.material.dispose();
    this.#hiddenPlayer.material.dispose();
    this.#ghosts.material.dispose();
    this.#ghosts.dispose();
  }
}

/**
 * Gold with two slate bands that show the roll. The ground can be the same gold, so the edge
 * has a snow ring inside a slate one.
 */
function createPlayerMaterial(colours: SceneColours): MeshLambertNodeMaterial {
  const material = new MeshLambertNodeMaterial();
  const snow = uniform(colours.snow);
  const bands = smoothstep(0.1, 0.07, positionGeometry.y.abs())
    .max(smoothstep(0.1, 0.07, positionGeometry.x.abs()))
    .mul(0.75);
  const rim = createRim();
  const slate = uniform(colours.slate);
  const edge = createEdge();
  const ringed = mix(mix(uniform(colours.gold), slate, bands), snow, rim);
  material.colorNode = mix(ringed, slate, edge);
  material.emissiveNode = snow.mul(rim).mul(edge.oneMinus()).mul(0.55);
  return material;
}

function createHiddenPlayerMaterial(colours: SceneColours): MeshBasicNodeMaterial {
  const material = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    depthFunc: GreaterDepth,
  });
  const rim = createRim();
  const edge = createEdge();
  const ringed = mix(uniform(colours.gold), uniform(colours.snow), rim);
  material.colorNode = mix(ringed, uniform(colours.slate), edge);
  material.opacityNode = mix(0.5, 0.95, rim.max(edge));
  return material;
}

/** 1 on the ring near the edge of the ball as seen by the camera, and 0 in the middle. */
function createRim() {
  return smoothstep(0.66, 0.58, normalView.dot(positionViewDirection));
}

/** 1 on the thin outermost ring. */
function createEdge() {
  return smoothstep(0.36, 0.3, normalView.dot(positionViewDirection));
}

function createGhostMaterial(colours: SceneColours): MeshLambertNodeMaterial {
  const material = new MeshLambertNodeMaterial({ transparent: true, opacity: GHOST_OPACITY });
  const band = smoothstep(0.16, 0.12, positionGeometry.y.abs()).mul(0.6);
  material.colorNode = mix(uniform(colours.snow), uniform(colours.slate), band);
  return material;
}
