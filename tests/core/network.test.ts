import { describe, expect, it } from 'vitest';
import { DATASET_NAMES, createDataset } from '../../src/core/datasets';
import { createLossEvaluator } from '../../src/core/network/loss-evaluator';
import { Mlp } from '../../src/core/network/mlp';
import { createOptimizerMemory, optimizers } from '../../src/core/optimizers';
import { Random } from '../../src/core/random';

describe('Mlp', () => {
  it('has 337 parameters by default and round-trips them through a flat array', () => {
    const mlp = new Mlp(new Random(1));
    const parameters = Float64Array.from({ length: 337 }, (_, i) => i / 100);
    mlp.setParameters(parameters);
    expect(mlp.getParameters()).toEqual(parameters);
  });

  it('returns copies, so changing one does not change the network', () => {
    const mlp = new Mlp(new Random(1));
    const before = mlp.getParameters();
    mlp.getParameters().fill(0);
    expect(mlp.getParameters()).toEqual(before);
  });

  it('rejects a flat array of the wrong length', () => {
    expect(() => new Mlp(new Random(1)).setParameters(new Float64Array(3))).toThrow(RangeError);
  });

  it('clearly lowers the loss on two moons in a short training run', () => {
    const random = new Random(7);
    const dataset = createDataset('moons', 128, 0.1, random.stream('data'));
    const mlp = new Mlp(random.stream('weights'));
    const initialLoss = mlp.lossAndGradient(dataset).loss;

    let parameters = mlp.getParameters();
    let memory = createOptimizerMemory(parameters.length);
    const settings = { learningRate: 0.02, momentum: 0.9 };
    for (let step = 0; step < 200; step++) {
      const { gradient } = mlp.lossAndGradient(dataset);
      ({ parameters, memory } = optimizers.adam(parameters, gradient, memory, settings));
      mlp.setParameters(parameters);
    }

    const finalLoss = mlp.lossAndGradient(dataset).loss;
    expect(initialLoss).toBeGreaterThan(0.4);
    expect(finalLoss).toBeLessThan(0.05);
  });
});

describe('createLossEvaluator', () => {
  it.each(DATASET_NAMES)('matches the autograd loss on %s, also when reused', (name) => {
    const random = new Random(11);
    const dataset = createDataset(name, 100, 0.1, random.stream('data'));
    const lossAt = createLossEvaluator(dataset);
    for (const stream of ['first', 'second', 'third']) {
      const mlp = new Mlp(random.stream(stream));
      expect(lossAt(mlp.getParameters())).toBeCloseTo(mlp.lossAndGradient(dataset).loss, 13);
    }
  });

  it('matches for another network shape', () => {
    const random = new Random(12);
    const dataset = createDataset('spirals', 50, 0, random.stream('data'));
    const mlp = new Mlp(random.stream('weights'), [2, 5, 1]);
    const lossAt = createLossEvaluator(dataset, [2, 5, 1]);
    expect(lossAt(mlp.getParameters())).toBeCloseTo(mlp.lossAndGradient(dataset).loss, 13);
  });
});
