import type { Dataset } from '../datasets';
import { Mlp } from '../network/mlp';
import { createOptimizerMemory, optimizers } from '../optimizers';
import type { Random } from '../random';

export interface TrainingProgress {
  readonly step: number;
  readonly loss: number;
  readonly parameters: Float64Array;
}

const SETTINGS = { learningRate: 0.01, momentum: 0.9 };
export const STEPS_PER_REPORT = 10;
/** The loss has settled when it drops by less than this over one stretch of steps. */
const SMALLEST_DROP = 0.004;
const STRETCH_STEPS = 100;
const FEWEST_STEPS = 300;
const MOST_STEPS = 1500;
/** Guessing costs 0.69. A loss that rests this high is on a plateau and has not finished. */
const PLATEAU_LOSS = 0.5;

/** Trains a new network on the whole dataset with Adam until the loss settles. */
export function* trainNetwork(
  dataset: Dataset,
  random: Random,
): Generator<TrainingProgress, TrainingProgress> {
  const network = new Mlp(random);
  let parameters = network.getParameters();
  let memory = createOptimizerMemory(parameters.length);
  let lastLoss = Infinity;

  for (let step = 0; ; step++) {
    const { loss, gradient } = network.lossAndGradient(dataset);
    const progress = { step, loss, parameters };
    if (step >= MOST_STEPS) return progress;
    if (step % STRETCH_STEPS === 0) {
      const hasSettled = lastLoss - loss < SMALLEST_DROP && loss < PLATEAU_LOSS;
      if (step >= FEWEST_STEPS && hasSettled) return progress;
      lastLoss = loss;
    }
    if (step % STEPS_PER_REPORT === 0) yield progress;
    const next = optimizers.adam(parameters, gradient, memory, SETTINGS);
    parameters = Float64Array.from(next.parameters);
    memory = next.memory;
    network.setParameters(parameters);
  }
}
