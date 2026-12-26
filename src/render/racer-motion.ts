import { STEPS_PER_SECOND } from '../core/race/fixed-step-clock';
import type { Racer } from '../core/race/racer';
import { Vector3 } from 'three/webgpu';
import type { HeightField } from './height-field';

const FALL_SECONDS = 1.6;
const GRAVITY = 9;
const SLOWEST_FALL_SPEED = 1.2;
const FASTEST_FALL_SPEED = 3.5;

/**
 * Smooth position of one racer between simulation steps. It shows the race one step late, so
 * there are always two known positions to blend. After an escape it adds a fall off the edge
 * that exists only on screen.
 */
export class RacerMotion {
  /** Contact point with the surface, or the falling ball's lowest point. */
  readonly position = new Vector3();
  /** How far the ball moved along the ground since the last update. */
  readonly movement = new Vector3();
  readonly #from = new Vector3();
  readonly #to = new Vector3();
  readonly #exitVelocity = new Vector3();
  #hasEscaped = false;
  #fallSeconds = 0;

  reset(racer: Racer, field: HeightField): void {
    this.#hasEscaped = false;
    this.#fallSeconds = 0;
    this.#place(this.#to, racer, field);
    this.#from.copy(this.#to);
    this.position.copy(this.#to);
    this.movement.set(0, 0, 0);
  }

  /** Call after every simulation step, including steps after this racer has stopped. */
  step(racer: Racer, field: HeightField): void {
    this.#from.copy(this.#to);
    this.#place(this.#to, racer, field);
    if (racer.status === 'escaped' && !this.#hasEscaped) {
      this.#hasEscaped = true;
      this.#exitVelocity.subVectors(this.#to, this.#from).setY(0);
      this.#exitVelocity.multiplyScalar(STEPS_PER_SECOND);
      pushOutwards(this.#exitVelocity, this.#to);
    }
  }

  /** `progress` runs from 0 at the last step to 1 at the next. */
  update(progress: number, elapsedSeconds: number, field: HeightField): void {
    this.movement.copy(this.position);
    if (this.#hasEscaped && this.#from.equals(this.#to)) {
      this.#fallSeconds = Math.min(this.#fallSeconds + elapsedSeconds, FALL_SECONDS);
      const time = this.#fallSeconds;
      this.position.copy(this.#to).addScaledVector(this.#exitVelocity, time);
      this.position.y -= (GRAVITY * time ** 2) / 2;
    } else {
      this.position.lerpVectors(this.#from, this.#to, progress);
      this.position.y = field.heightAt(this.position.x, this.position.z);
    }
    this.movement.subVectors(this.position, this.movement);
  }

  /** The point this racer passed on its way from the last step, for drawing exact trails. */
  get lastStepPosition(): Vector3 {
    return this.#from;
  }

  get isOnSurface(): boolean {
    return this.#fallSeconds === 0;
  }

  /** 1 while racing, then down to 0 over the fall. */
  get visibility(): number {
    return 1 - (this.#fallSeconds / FALL_SECONDS) ** 2;
  }

  #place(target: Vector3, { position }: Racer, field: HeightField): void {
    const x = field.toWorldX(position.x);
    const z = field.toWorldZ(position.y);
    target.set(x, field.heightAt(x, z), z);
  }
}

/** Keeps the fall short and aimed away from the block, whatever the last step looked like. */
function pushOutwards(velocity: Vector3, exit: Vector3): void {
  velocity.clampLength(0, FASTEST_FALL_SPEED);
  if (Math.abs(exit.x) > Math.abs(exit.z)) {
    velocity.x = Math.sign(exit.x) * Math.max(Math.abs(velocity.x), SLOWEST_FALL_SPEED);
  } else {
    velocity.z = Math.sign(exit.z) * Math.max(Math.abs(velocity.z), SLOWEST_FALL_SPEED);
  }
}
