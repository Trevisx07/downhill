import { hypot } from '../core/maths';
import type { Level } from '../core/race/levels';
import type { Racer } from '../core/race/racer';
import type { Point } from '../core/surfaces/surface';
import type { GripReading } from './grip-gauge';

/**
 * Why the player is not getting anywhere:
 * - dip: resting in a hollow whose bottom is above the target
 * - slipping: the learning rate is too high for the ground most of the time
 * - restless: bouncing around, too shaken to settle
 * - slow: heading the right way, but barely moving
 */
export type Trouble = 'dip' | 'slipping' | 'restless' | 'slow';

const WINDOW_STEPS = 150;
/** Progress means a new lowest loss at least this much below the last one. */
const PROGRESS_SHARE = 0.85;
/** Staying within this share of the domain's width counts as staying put. */
const RESTING_SHARE = 0.07;
const SLIPPING_SHARE = 0.6;
const RESTLESS_RATIO = 3;

/** Watches the player in short windows and names the trouble when progress stops. */
export class ProgressMonitor {
  readonly #level: Level;
  #trouble: Trouble | null = null;
  #lowestEver = Infinity;
  /** Where the ball rests while the trouble is a dip. */
  #dip: Point | null = null;

  #steps = 0;
  #slippingSteps = 0;
  #totalLoss = 0;
  #lowest: { loss: number; bottom: number } = { loss: Infinity, bottom: 0 };
  #origin: Point | null = null;
  #isStayingPut = true;

  constructor(level: Level) {
    this.#level = level;
  }

  get trouble(): Trouble | null {
    return this.#trouble;
  }

  /** Call after every step while the player is racing. */
  observe({ loss, position }: Racer, grip: GripReading): void {
    if (this.#dip && !this.#isNear(position, this.#dip)) {
      // Out of the dip, so the advice is out of date at once.
      this.#dip = null;
      this.#trouble = null;
    }
    this.#origin ??= position;
    this.#steps++;
    this.#totalLoss += loss;
    if (grip.load > 1) this.#slippingSteps++;
    if (loss < this.#lowest.loss) {
      this.#lowest = { loss, bottom: this.#findBottom(position, loss, grip) };
    }
    if (!this.#isNear(position, this.#origin)) this.#isStayingPut = false;
    if (this.#steps === WINDOW_STEPS) this.#closeWindow(position);
  }

  #closeWindow(position: Point): void {
    const hasImproved = this.#lowest.loss < PROGRESS_SHARE * this.#lowestEver;
    this.#trouble = hasImproved ? null : this.#diagnose();
    this.#dip = this.#trouble === 'dip' ? position : null;
    this.#lowestEver = Math.min(this.#lowestEver, this.#lowest.loss);
    this.#steps = 0;
    this.#slippingSteps = 0;
    this.#totalLoss = 0;
    this.#lowest = { loss: Infinity, bottom: 0 };
    this.#origin = null;
    this.#isStayingPut = true;
  }

  #isNear(a: Point, b: Point): boolean {
    const { xMin, xMax } = this.#level.surface.domain;
    return hypot(a.x - b.x, a.y - b.y) < RESTING_SHARE * (xMax - xMin);
  }

  #diagnose(): Trouble {
    const { targetLoss } = this.#level;
    const { loss, bottom } = this.#lowest;
    if (this.#slippingSteps > SLIPPING_SHARE * WINDOW_STEPS) return 'slipping';
    if (this.#isStayingPut && bottom > targetLoss) return 'dip';
    const isRestless =
      loss <= targetLoss || this.#totalLoss / WINDOW_STEPS > RESTLESS_RATIO * Math.max(loss, 0);
    return isRestless ? 'restless' : 'slow';
  }

  /**
   * The lowest loss of the hollow the ball is in, if the ground kept its present curve. Where
   * the ground is not a hollow the answer is 0, because the way down is still open.
   */
  #findBottom({ x, y }: Point, loss: number, { curvature: { xx, xy, yy } }: GripReading): number {
    const determinant = xx * yy - xy * xy;
    if (determinant <= 0 || xx <= 0) return 0;
    const slope = this.#level.surface.gradient(x, y);
    const drop =
      (yy * slope.x * slope.x - 2 * xy * slope.x * slope.y + xx * slope.y * slope.y) /
      (2 * determinant);
    return Math.max(0, loss - drop);
  }
}
