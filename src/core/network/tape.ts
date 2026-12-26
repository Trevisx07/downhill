import { exp, log1p, tanh } from '../maths';

/** A row-major matrix and the gradient of the loss with respect to it. */
export interface Tensor {
  readonly rows: number;
  readonly columns: number;
  readonly data: Float64Array;
  readonly gradient: Float64Array;
}

export function createTensor(
  rows: number,
  columns: number,
  data: Float64Array = new Float64Array(rows * columns),
  gradient: Float64Array = new Float64Array(rows * columns),
): Tensor {
  if (data.length !== rows * columns || gradient.length !== rows * columns) {
    throw new RangeError(`Expected ${rows * columns} values for a ${rows}x${columns} tensor`);
  }
  return { rows, columns, data, gradient };
}

/**
 * Reverse-mode autograd on whole matrices. Each operation computes its result and records
 * how to pass gradients back. Gradients add up, so a tensor may be used more than once.
 */
export class Tape {
  readonly #backwardSteps: (() => void)[] = [];

  matmul(left: Tensor, right: Tensor): Tensor {
    if (left.columns !== right.rows) {
      throw new RangeError(
        `Cannot multiply ${left.rows}x${left.columns} by ${right.rows}x${right.columns}`,
      );
    }
    const inner = left.columns;
    const { rows } = left;
    const { columns } = right;
    const output = createTensor(rows, columns);
    multiplyInto(output.data, left.data, right.data, rows, inner, columns);

    this.#backwardSteps.push(() => {
      const upstream = output.gradient;
      for (let row = 0; row < rows; row++) {
        const start = row * columns;
        for (let k = 0; k < inner; k++) {
          const factor = left.data[row * inner + k];
          const weights = k * columns;
          let leftGradient = 0;
          for (let column = 0; column < columns; column++) {
            const value = upstream[start + column];
            leftGradient += value * right.data[weights + column];
            right.gradient[weights + column] += factor * value;
          }
          left.gradient[row * inner + k] += leftGradient;
        }
      }
    });
    return output;
  }

  /** Adds a single row, such as a bias, to every row of the input. */
  addRow(input: Tensor, row: Tensor): Tensor {
    if (row.rows !== 1 || row.columns !== input.columns) {
      throw new RangeError(`Expected a 1x${input.columns} row, got ${row.rows}x${row.columns}`);
    }
    const { rows, columns } = input;
    const output = createTensor(rows, columns);
    for (let start = 0; start < output.data.length; start += columns) {
      for (let column = 0; column < columns; column++) {
        output.data[start + column] = input.data[start + column] + row.data[column];
      }
    }

    this.#backwardSteps.push(() => {
      for (let start = 0; start < output.gradient.length; start += columns) {
        for (let column = 0; column < columns; column++) {
          const upstream = output.gradient[start + column];
          input.gradient[start + column] += upstream;
          row.gradient[column] += upstream;
        }
      }
    });
    return output;
  }

  tanh(input: Tensor): Tensor {
    const output = createTensor(input.rows, input.columns);
    for (let i = 0; i < output.data.length; i++) output.data[i] = tanh(input.data[i]);

    this.#backwardSteps.push(() => {
      for (let i = 0; i < output.gradient.length; i++) {
        input.gradient[i] += output.gradient[i] * (1 - output.data[i] * output.data[i]);
      }
    });
    return output;
  }

  /** Mean binary cross-entropy between logits and 0 or 1 labels, as a 1x1 tensor. */
  binaryCrossEntropy(logits: Tensor, labels: Float64Array): Tensor {
    if (logits.data.length !== labels.length) {
      throw new RangeError(`Got ${logits.data.length} logits for ${labels.length} labels`);
    }
    const count = labels.length;
    const output = createTensor(1, 1);
    for (let i = 0; i < count; i++) {
      output.data[0] += crossEntropyFromLogit(logits.data[i], labels[i]) / count;
    }

    this.#backwardSteps.push(() => {
      for (let i = 0; i < count; i++) {
        const probability = 1 / (1 + exp(-logits.data[i]));
        logits.gradient[i] += (output.gradient[0] * (probability - labels[i])) / count;
      }
    });
    return output;
  }

  /** Fills in the gradient of every tensor that led to this 1x1 loss. */
  backward(loss: Tensor): void {
    if (loss.data.length !== 1) throw new RangeError('Backward needs a 1x1 loss');
    loss.gradient[0] = 1;
    for (const step of this.#backwardSteps.toReversed()) step();
  }
}

/** Written so that a large logit of either sign cannot overflow or take the log of zero. */
export function crossEntropyFromLogit(logit: number, label: number): number {
  return Math.max(logit, 0) - logit * label + log1p(exp(-Math.abs(logit)));
}

function multiplyInto(
  output: Float64Array,
  left: Float64Array,
  right: Float64Array,
  rows: number,
  inner: number,
  columns: number,
): void {
  for (let row = 0; row < rows; row++) {
    const start = row * columns;
    for (let k = 0; k < inner; k++) {
      const factor = left[row * inner + k];
      const weights = k * columns;
      for (let column = 0; column < columns; column++) {
        output[start + column] += factor * right[weights + column];
      }
    }
  }
}
