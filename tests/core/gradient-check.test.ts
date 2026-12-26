import { afterAll, describe, expect, it } from 'vitest';
import { DATASET_NAMES, createDataset } from '../../src/core/datasets';
import { createLossEvaluator } from '../../src/core/network/loss-evaluator';
import { Mlp } from '../../src/core/network/mlp';
import { Tape, createTensor } from '../../src/core/network/tape';
import { Random } from '../../src/core/random';
import { centralDifference, relativeError } from './numeric-gradient';

const SEEDS = [1, 2, 3, 4, 5];
const STEP = 1e-3;
const TOLERANCE = 1e-6;

describe('autograd against central differences', () => {
  let worstError = 0;
  afterAll(() => {
    console.log(`Gradient check: maximum relative error ${worstError.toExponential(2)}`);
  });

  for (const name of DATASET_NAMES) {
    it.each(SEEDS)(`matches for every parameter on ${name}, seed %i`, (seed) => {
      const random = new Random(seed);
      const dataset = createDataset(name, 64, 0.1, random.stream('data'));
      const mlp = new Mlp(random.stream('weights'));
      const parameters = mlp.getParameters();
      const { gradient } = mlp.lossAndGradient(dataset);
      const lossAt = createLossEvaluator(dataset);

      const errors = Array.from(parameters, (original, i) => {
        const numeric = centralDifference(
          (value) => lossAt(parameters.with(i, value)),
          original,
          STEP,
        );
        return relativeError(gradient[i], numeric);
      });

      const largest = Math.max(...errors);
      worstError = Math.max(worstError, largest);
      expect(largest).toBeLessThan(TOLERANCE);
    });
  }
});

describe('tape', () => {
  it('adds up gradients when a tensor is used twice', () => {
    const tape = new Tape();
    const a = createTensor(1, 1, Float64Array.of(1.5));
    const loss = tape.binaryCrossEntropy(tape.matmul(a, a), Float64Array.of(0));
    tape.backward(loss);
    // d/da log(1 + exp(a^2)) = 2a * sigmoid(a^2)
    expect(a.gradient[0]).toBeCloseTo(3 / (1 + Math.exp(-2.25)), 14);
  });

  it('keeps the loss and gradient finite for extreme logits', () => {
    const tape = new Tape();
    const logits = createTensor(4, 1, Float64Array.of(1000, -1000, 1000, -1000));
    const loss = tape.binaryCrossEntropy(logits, Float64Array.of(1, 0, 0, 1));
    tape.backward(loss);
    expect(loss.data[0]).toBe(500);
    expect(Array.from(logits.gradient)).toEqual([0, 0, 0.25, -0.25]);
  });
});
