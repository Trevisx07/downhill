import type { Racer } from '../core/race/racer';

/** The true loss of every racer at every step, in arrays that are allocated once. */
export class LossHistory {
  readonly #losses: readonly Float64Array[];
  readonly #lengths: number[];

  constructor(racers: readonly Racer[], stepLimit: number) {
    this.#losses = racers.map(() => new Float64Array(stepLimit + 1));
    this.#lengths = racers.map(() => 0);
    this.record(racers);
  }

  /** Call after every step. A racer that has stopped keeps its last loss and adds no more. */
  record(racers: readonly Racer[]): void {
    racers.forEach(({ steps, loss }, i) => {
      if (steps < this.#lengths[i]) return;
      this.#losses[i][steps] = loss;
      this.#lengths[i] = steps + 1;
    });
  }

  get racerCount(): number {
    return this.#losses.length;
  }

  /** The losses of one racer from step 0. This is a view, not a copy. */
  of(racer: number): Float64Array {
    return this.#losses[racer].subarray(0, this.#lengths[racer]);
  }
}
