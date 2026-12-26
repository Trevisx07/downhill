import type { Dataset } from '../datasets';
import { createLossEvaluator } from '../network/loss-evaluator';
import { Mlp } from '../network/mlp';
import type { MeasuredSlope } from '../race/randomness';
import type { Random } from '../random';
import type { Point } from '../surfaces/surface';

/** A flat 2D slice through weight space, as plain data that can be sent between threads. */
export interface Slice {
  readonly dataset: Dataset;
  /** The trained weights. They sit at (0, 0). */
  readonly trained: Float64Array;
  readonly directions: readonly [Float64Array, Float64Array];
}

/**
 * The network on a slice: f(a, b) = loss(trained + a * d1 + b * d2). Everything here comes from
 * the real network, never from a grid of heights.
 */
export class LossPlane {
  readonly #slice: Slice;
  readonly #lossOf: (parameters: Float64Array) => number;
  readonly #network = new Mlp(null);

  constructor(slice: Slice) {
    this.#slice = slice;
    this.#lossOf = createLossEvaluator(slice.dataset);
  }

  parametersAt(a: number, b: number): Float64Array {
    const { trained, directions } = this.#slice;
    const [first, second] = directions;
    return trained.map((weight, i) => weight + a * first[i] + b * second[i]);
  }

  /** The loss over the whole dataset. */
  value(a: number, b: number): number {
    return this.#lossOf(this.parametersAt(a, b));
  }

  /** The slope over the whole dataset. */
  gradient(a: number, b: number): Point {
    return this.#findSlope(a, b, this.#slice.dataset);
  }

  /** Shuffles the dataset. A batch of n is then the first n samples of this order. */
  drawBatches(random: Random): MeasuredSlope {
    const shuffled = shuffle(this.#slice.dataset, random);
    return ({ x, y }, batchSize) => {
      const size = Math.min(Math.round(batchSize), shuffled.size);
      return this.#findSlope(x, y, {
        size,
        points: shuffled.points.subarray(0, 2 * size),
        labels: shuffled.labels.subarray(0, size),
      });
    };
  }

  /** The gradient g of all weights, seen along the two directions: (g . d1, g . d2). */
  #findSlope(a: number, b: number, samples: Dataset): Point {
    this.#network.setParameters(this.parametersAt(a, b));
    const { gradient } = this.#network.lossAndGradient(samples);
    const [first, second] = this.#slice.directions;
    let x = 0;
    let y = 0;
    for (let i = 0; i < gradient.length; i++) {
      x += gradient[i] * first[i];
      y += gradient[i] * second[i];
    }
    return { x, y };
  }
}

/** A copy of the dataset in random order, by the Fisher-Yates shuffle. */
function shuffle({ size, points, labels }: Dataset, random: Random): Dataset {
  const shuffled = { size, points: points.slice(), labels: labels.slice() };
  for (let last = size - 1; last > 0; last--) {
    const other = Math.floor(random.uniform() * (last + 1));
    swap(shuffled.labels, last, other);
    swap(shuffled.points, 2 * last, 2 * other);
    swap(shuffled.points, 2 * last + 1, 2 * other + 1);
  }
  return shuffled;
}

function swap(values: Float64Array, a: number, b: number): void {
  const value = values[a];
  values[a] = values[b];
  values[b] = value;
}
