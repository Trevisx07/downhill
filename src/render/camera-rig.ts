import { MathUtils, Vector3 } from 'three/webgpu';
import type { HeightField } from './height-field';

/** A showcase slowly circles the block and is meant for screens without a race. */
export type CameraMode = 'chase' | 'overview' | 'showcase';

/** Where the camera looks, and where it sits around that point. */
interface Pose {
  readonly target: Vector3;
  yaw: number;
  pitch: number;
  radius: number;
}

export const VERTICAL_FIELD_OF_VIEW = 35;
export const LOWEST_CLEARANCE = 0.45;
const LOWEST_PITCH = MathUtils.degToRad(10);
const HIGHEST_PITCH = MathUtils.degToRad(82);
const CLOSEST_ZOOM = 0.45;
const FARTHEST_ZOOM = 1.8;

const CHASE_RADIUS = 7.2;
const CHASE_PITCH = MathUtils.degToRad(32);
const LOOK_AHEAD = 1.2;
const TILT_WITHOUT_LOOK_AHEAD = MathUtils.degToRad(30);
const OVERVIEW_YAW = MathUtils.degToRad(28);
const OVERVIEW_PITCH = MathUtils.degToRad(44);
/** Half the height and width the block needs on screen, in world units. */
const OVERVIEW_HALF_HEIGHT = 7;
const OVERVIEW_HALF_WIDTH = 7.9;

const SHOWCASE_PITCH = MathUtils.degToRad(33);
const SHOWCASE_TURN_SPEED = MathUtils.degToRad(3.5);

const SWEEP_SECONDS = 2.6;
const SWEEP_TURN = MathUtils.degToRad(75);
const POSE_DAMPING = 2.6;
const TARGET_DAMPING = 5;
/** How far the look-at point may be from the racer, on a screen without panels. */
const LONGEST_LAG = 1.5;
const HEADING_DAMPING = 1.1;
/** Slower drift than this, in units per second, does not turn the camera. */
const SLOWEST_HEADING_SPEED = 0.12;
const SIGHT_SAMPLES = 24;
const SIGHT_MARGIN = 0.05;
/** The camera should see the ball down to this height above the ground. */
const SIGHT_HEIGHT = 0.03;
const STEEPEST_SIGHT_LIFT = 3;
const SIGHT_HALF_WIDTH = 0.13;

const BASE_PITCH: Readonly<Record<CameraMode, number>> = {
  chase: CHASE_PITCH,
  overview: OVERVIEW_PITCH,
  showcase: SHOWCASE_PITCH,
};

/** Works out the camera position. It knows the ground, but nothing about the renderer. */
export class CameraRig {
  readonly position = new Vector3();
  readonly target = new Vector3();
  readonly #prefersReducedMotion: boolean;
  readonly #current: Pose = createPose();
  readonly #wanted: Pose = createPose();
  readonly #sweepStart: Pose = createPose();
  readonly #averageVelocity = new Vector3();
  #mode: CameraMode = 'chase';
  #aspect = 1;
  #heightShare = 1;
  #heading = 0;
  #yawOffset = 0;
  #pitchOffset = 0;
  #zoom = 1;
  #sweepSeconds = SWEEP_SECONDS;
  #mustCut = true;
  #showcaseTurn = 0;

  constructor(prefersReducedMotion: boolean) {
    this.#prefersReducedMotion = prefersReducedMotion;
  }

  get mode(): CameraMode {
    return this.#mode;
  }

  get isSweeping(): boolean {
    return this.#sweepSeconds < SWEEP_SECONDS;
  }

  /**
   * Describes the part of the screen that no panel covers: its width divided by its height, and
   * its share of the full screen height.
   */
  setFreeSpace(aspect: number, heightShare: number): void {
    this.#aspect = aspect;
    this.#heightShare = heightShare;
  }

  setMode(mode: CameraMode): void {
    this.#mode = mode;
    this.#resetLook();
    this.skipSweep();
    if (this.#prefersReducedMotion) this.#mustCut = true;
  }

  /**
   * Faces the camera downhill from the racer. An opening sweep starts from wherever the camera
   * is, or from high above if it has not been anywhere yet.
   */
  start(racer: Vector3, field: HeightField, withSweep: boolean): void {
    this.#heading = findDownhill(racer, field);
    this.#averageVelocity.set(0, 0, 0);
    this.#resetLook();
    const isFirstView = this.#mustCut;
    this.#mustCut = true;
    this.#sweepSeconds = SWEEP_SECONDS;
    if (withSweep && this.#mode === 'chase' && !this.#prefersReducedMotion) {
      if (isFirstView) {
        this.#aimAround(this.#sweepStart, OVERVIEW_YAW + SWEEP_TURN, OVERVIEW_PITCH);
      } else {
        copyPose(this.#sweepStart, this.#current);
      }
      this.#sweepSeconds = 0;
    }
  }

  skipSweep(): void {
    this.#sweepSeconds = SWEEP_SECONDS;
  }

  /** Turns the view by angles in radians. */
  look(yaw: number, pitch: number): void {
    this.skipSweep();
    this.#yawOffset += yaw;
    const base = BASE_PITCH[this.#mode];
    this.#pitchOffset = MathUtils.clamp(
      this.#pitchOffset + pitch,
      LOWEST_PITCH - base,
      HIGHEST_PITCH - base,
    );
  }

  /** Moves closer for a factor below 1 and away for one above it. */
  zoom(factor: number): void {
    this.skipSweep();
    this.#zoom = MathUtils.clamp(this.#zoom * factor, CLOSEST_ZOOM, FARTHEST_ZOOM);
  }

  update(elapsedSeconds: number, racer: Vector3, movement: Vector3, field: HeightField): void {
    if (elapsedSeconds > 0) this.#turnTowards(movement, elapsedSeconds);
    if (this.#mode === 'chase') this.#aimChase(this.#wanted, racer, field);
    else if (this.#mode === 'overview') {
      this.#aimAround(this.#wanted, OVERVIEW_YAW, OVERVIEW_PITCH);
    } else {
      if (!this.#prefersReducedMotion) this.#showcaseTurn += SHOWCASE_TURN_SPEED * elapsedSeconds;
      this.#aimAround(this.#wanted, OVERVIEW_YAW + this.#showcaseTurn, SHOWCASE_PITCH);
    }

    if (this.isSweeping) {
      this.#sweepSeconds += elapsedSeconds;
      const share = MathUtils.smootherstep(this.#sweepSeconds, 0, SWEEP_SECONDS);
      copyPose(this.#current, this.#sweepStart);
      blendPose(this.#current, this.#wanted, share, share);
    } else if (this.#mustCut) {
      copyPose(this.#current, this.#wanted);
    } else {
      blendPose(
        this.#current,
        this.#wanted,
        dampingShare(TARGET_DAMPING, elapsedSeconds),
        dampingShare(POSE_DAMPING, elapsedSeconds),
      );
    }
    this.#mustCut = false;

    const { target, yaw, pitch, radius } = this.#current;
    if (this.#mode === 'chase' && !this.isSweeping) {
      // Damping lags behind a sudden jump, so a leash keeps the ball in view.
      const leash = LONGEST_LAG * this.#heightShare;
      target.sub(racer).clampLength(0, leash).add(racer);
    }
    this.target.copy(target);
    this.position.setFromSphericalCoords(radius, Math.PI / 2 - pitch, yaw).add(target);
    if (this.#mode === 'chase') {
      const tilt = liftIntoSight(this.position, racer, field);
      // From high above, looking ahead would push the ball to the bottom of the view.
      this.target.lerp(racer, Math.min(1, tilt / TILT_WITHOUT_LOOK_AHEAD));
    }
    const ground = field.heightAt(this.position.x, this.position.z);
    this.position.y = Math.max(this.position.y, ground + LOWEST_CLEARANCE);
  }

  #turnTowards(movement: Vector3, elapsedSeconds: number): void {
    if (this.#prefersReducedMotion) return;
    const share = dampingShare(HEADING_DAMPING, elapsedSeconds);
    this.#averageVelocity.multiplyScalar(1 - share);
    this.#averageVelocity.addScaledVector(movement, share / elapsedSeconds);
    const { x, z } = this.#averageVelocity;
    if (Math.hypot(x, z) > SLOWEST_HEADING_SPEED) this.#heading = Math.atan2(x, z);
  }

  #aimChase(pose: Pose, racer: Vector3, field: HeightField): void {
    // With little height to spare, the ball has to stay closer to the middle.
    const reach = LOOK_AHEAD * this.#heightShare ** 2;
    const x = racer.x + reach * Math.sin(this.#heading);
    const z = racer.z + reach * Math.cos(this.#heading);
    pose.target.set(x, (racer.y + field.heightAt(x, z)) / 2, z);
    pose.yaw = this.#heading + Math.PI + this.#yawOffset;
    pose.pitch = CHASE_PITCH + this.#pitchOffset;
    // Narrow screens see less to each side, so the camera stands further back.
    pose.radius = CHASE_RADIUS * this.#zoom * Math.max(1, Math.min(1.5, 1.1 / this.#aspect));
  }

  /** Frames the whole block. */
  #aimAround(pose: Pose, yaw: number, pitch: number): void {
    const halfView = this.#heightShare * Math.tan(MathUtils.degToRad(VERTICAL_FIELD_OF_VIEW / 2));
    const radius = Math.max(
      OVERVIEW_HALF_HEIGHT / halfView,
      OVERVIEW_HALF_WIDTH / (halfView * this.#aspect),
    );
    pose.target.set(0, 0, 0);
    pose.yaw = yaw + this.#yawOffset;
    pose.pitch = pitch + this.#pitchOffset;
    pose.radius = radius * this.#zoom;
  }

  #resetLook(): void {
    this.#yawOffset = 0;
    this.#pitchOffset = 0;
    this.#zoom = 1;
  }
}

function createPose(): Pose {
  return { target: new Vector3(), yaw: 0, pitch: 0, radius: 1 };
}

function copyPose(pose: Pose, source: Pose): void {
  pose.target.copy(source.target);
  pose.yaw = source.yaw;
  pose.pitch = source.pitch;
  pose.radius = source.radius;
}

function blendPose(pose: Pose, towards: Pose, targetShare: number, orbitShare: number): void {
  pose.target.lerp(towards.target, targetShare);
  pose.yaw += orbitShare * shortestTurn(pose.yaw, towards.yaw);
  pose.pitch += orbitShare * (towards.pitch - pose.pitch);
  pose.radius += orbitShare * (towards.radius - pose.radius);
}

function shortestTurn(from: number, to: number): number {
  return MathUtils.euclideanModulo(to - from + Math.PI, 2 * Math.PI) - Math.PI;
}

/** Share of the way to move this frame, so damping looks the same at any frame rate. */
function dampingShare(rate: number, elapsedSeconds: number): number {
  return 1 - Math.exp(-rate * elapsedSeconds);
}

/**
 * The direction where the ground is lowest on average. Looking along a few units of ground
 * keeps small bumps near the racer from hiding the way the land falls.
 */
function findDownhill(racer: Vector3, field: HeightField): number {
  const directions = 16;
  const reaches = [1, 1.5, 2, 2.5, 3];
  let best = 0;
  let lowest = Infinity;
  for (let i = 0; i < directions; i++) {
    const angle = (2 * Math.PI * i) / directions;
    let height = 0;
    for (const reach of reaches) {
      height += field.heightAt(
        racer.x + reach * Math.sin(angle),
        racer.z + reach * Math.cos(angle),
      );
    }
    if (height < lowest) {
      lowest = height;
      best = angle;
    }
  }
  return best;
}

/**
 * Tilts the camera up until no ridge hides either side of the ball. It keeps its distance, so
 * the ball stays the same size even at the bottom of a deep dip. Returns the tilt in radians.
 */
function liftIntoSight(camera: Vector3, racer: Vector3, field: HeightField): number {
  const distance = camera.distanceTo(racer);
  const flatDistance = Math.hypot(camera.x - racer.x, camera.z - racer.z);
  if (flatDistance === 0) return 0;
  const sideX = (SIGHT_HALF_WIDTH * (camera.z - racer.z)) / flatDistance;
  const sideZ = (SIGHT_HALF_WIDTH * (racer.x - camera.x)) / flatDistance;
  const { y } = camera;
  let highest = y;
  for (const side of [-1, 0, 1]) {
    camera.y = y;
    liftAbove(camera, racer, side * sideX, side * sideZ, field);
    highest = Math.max(highest, camera.y);
  }
  if (highest === y) return 0;
  camera.y = highest;
  const tilt = Math.atan2(highest - racer.y, flatDistance) - Math.atan2(y - racer.y, flatDistance);
  // Sliding along a line of sight that is already clear keeps it clear.
  camera.sub(racer).setLength(distance).add(racer);
  return tilt;
}

/** Clears the line of sight that runs beside the middle one by a fixed offset. */
function liftAbove(
  camera: Vector3,
  racer: Vector3,
  offsetX: number,
  offsetZ: number,
  field: HeightField,
): void {
  const visiblePoint = racer.y + SIGHT_HEIGHT;
  const flatDistance = Math.hypot(camera.x - racer.x, camera.z - racer.z);
  let needed = camera.y;
  for (let i = 1; i < SIGHT_SAMPLES; i++) {
    const share = i / SIGHT_SAMPLES;
    const x = racer.x + offsetX + share * (camera.x - racer.x);
    const z = racer.z + offsetZ + share * (camera.z - racer.z);
    needed = Math.max(
      needed,
      visiblePoint + (field.heightAt(x, z) + SIGHT_MARGIN - visiblePoint) / share,
    );
  }
  camera.y = Math.min(needed, Math.max(camera.y, racer.y + STEEPEST_SIGHT_LIFT * flatDistance));
}
