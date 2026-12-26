import { describe, expect, it } from 'vitest';
import {
  OPTIMIZER_NAMES,
  type OptimizerName,
  type OptimizerSettings,
  createOptimizerMemory,
  optimizers,
} from '../../src/core/optimizers';

interface Step extends OptimizerSettings {
  readonly gradient: number;
}

/** Settings change on the last step, as they do when the player moves a slider. */
const STEPS: readonly Step[] = [
  { gradient: 2, learningRate: 0.1, momentum: 0.9 },
  { gradient: 1, learningRate: 0.1, momentum: 0.9 },
  { gradient: -1, learningRate: 0.05, momentum: 0.5 },
];

/** Starts at 1 and returns the parameter after each step. */
function run(name: OptimizerName): number[] {
  let parameters = Float64Array.of(1);
  let memory = createOptimizerMemory(1);
  return STEPS.map(({ gradient, ...settings }) => {
    const result = optimizers[name](parameters, Float64Array.of(gradient), memory, settings);
    parameters = Float64Array.from(result.parameters);
    memory = result.memory;
    return parameters[0];
  });
}

describe('optimizers', () => {
  // SGD and Momentum are worked out by hand. The Adam values come from a separate
  // 40-digit decimal calculation of the formulas in the Adam paper.
  it.each<[OptimizerName, number[]]>([
    ['sgd', [0.8, 0.7, 0.75]],
    // Velocity: 2, then 0.9 * 2 + 1 = 2.8, then 0.5 * 2.8 - 1 = 0.4
    ['momentum', [0.8, 0.52, 0.5]],
    ['adam', [0.9000000005, 0.8067820372085098, 0.8281788543631723]],
  ])('%s matches the expected steps', (name, expected) => {
    run(name).forEach((value, i) => {
      expect(value).toBeCloseTo(expected[i], 14);
    });
  });

  it.each(OPTIMIZER_NAMES)('%s leaves its inputs unchanged', (name) => {
    const parameters = Float64Array.of(1, 2);
    const gradient = Float64Array.of(3, 4);
    const memory = createOptimizerMemory(2);
    optimizers[name](parameters, gradient, memory, { learningRate: 0.1, momentum: 0.9 });
    expect(parameters).toEqual(Float64Array.of(1, 2));
    expect(gradient).toEqual(Float64Array.of(3, 4));
    expect(memory).toEqual(createOptimizerMemory(2));
  });
});
