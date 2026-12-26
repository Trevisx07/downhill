import type { Dataset } from '../datasets';
import type { Random } from '../random';
import { DEFAULT_LAYER_SIZES, countParameters, layOutLayers } from './layout';
import { Tape, type Tensor, createTensor } from './tape';

interface Layer {
  readonly weights: Tensor;
  readonly biases: Tensor;
}

export interface LossAndGradient {
  readonly loss: number;
  readonly gradient: Float64Array;
}

/** A tanh network with one output logit. */
export class Mlp {
  // Every layer tensor is a view into these two arrays, so flat reads and writes are one copy.
  readonly #parameters: Float64Array;
  readonly #gradient: Float64Array;
  readonly #layers: readonly Layer[];

  /** Without a random source every weight starts at 0, ready for setParameters. */
  constructor(random: Random | null, layerSizes: readonly number[] = DEFAULT_LAYER_SIZES) {
    const parameterCount = countParameters(layerSizes);
    this.#parameters = new Float64Array(parameterCount);
    this.#gradient = new Float64Array(parameterCount);

    const viewOf = (rows: number, columns: number, start: number): Tensor => {
      const end = start + rows * columns;
      return createTensor(
        rows,
        columns,
        this.#parameters.subarray(start, end),
        this.#gradient.subarray(start, end),
      );
    };
    this.#layers = layOutLayers(layerSizes).map((layer) => ({
      weights: viewOf(layer.inputs, layer.outputs, layer.weightsStart),
      biases: viewOf(1, layer.outputs, layer.biasesStart),
    }));
    if (random) for (const { weights } of this.#layers) initialiseWeights(weights, random);
  }

  /** A copy of every weight and bias, in the order given by layOutLayers. */
  getParameters(): Float64Array {
    return this.#parameters.slice();
  }

  setParameters(parameters: Float64Array): void {
    if (parameters.length !== this.#parameters.length) {
      throw new RangeError(
        `Expected ${this.#parameters.length} parameters, got ${parameters.length}`,
      );
    }
    this.#parameters.set(parameters);
  }

  /** Mean loss over the dataset and its gradient, in the same order as the parameters. */
  lossAndGradient({ size, points, labels }: Dataset): LossAndGradient {
    this.#gradient.fill(0);
    const tape = new Tape();
    const loss = tape.binaryCrossEntropy(
      this.#forward(tape, createTensor(size, 2, points)),
      labels,
    );
    tape.backward(loss);
    return { loss: loss.data[0], gradient: this.#gradient.slice() };
  }

  #forward(tape: Tape, input: Tensor): Tensor {
    return this.#layers.reduce((activation, { weights, biases }, index) => {
      const sum = tape.addRow(tape.matmul(activation, weights), biases);
      const isOutput = index === this.#layers.length - 1;
      return isOutput ? sum : tape.tanh(sum);
    }, input);
  }
}

/** Xavier initialisation, which keeps tanh layers out of their flat ends. */
function initialiseWeights(weights: Tensor, random: Random): void {
  const spread = Math.sqrt(2 / (weights.rows + weights.columns));
  for (let i = 0; i < weights.data.length; i++) weights.data[i] = spread * random.normal();
}
