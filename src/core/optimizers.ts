export const OPTIMIZER_NAMES = ['sgd', 'momentum', 'adam'] as const;
export type OptimizerName = (typeof OPTIMIZER_NAMES)[number];

export interface OptimizerSettings {
  readonly learningRate: number;
  /** Ignored by SGD. Adam uses it as beta1. */
  readonly momentum: number;
}

/** What an optimizer remembers between steps. Each one uses only the parts it needs. */
export interface OptimizerMemory {
  /** Momentum's velocity, or Adam's running mean of the gradient. */
  readonly firstMoment: Float64Array;
  /** Adam's running mean of the squared gradient. */
  readonly secondMoment: Float64Array;
  /** Products of every beta used so far, so bias correction stays right when beta1 changes. */
  readonly beta1Product: number;
  readonly beta2Product: number;
}

export interface OptimizerResult {
  readonly parameters: Float64Array;
  readonly memory: OptimizerMemory;
}

/** Takes one step and returns new state. The inputs are never changed. */
export type Optimizer = (
  parameters: Float64Array,
  gradient: Float64Array,
  memory: OptimizerMemory,
  settings: OptimizerSettings,
) => OptimizerResult;

const ADAM_BETA2 = 0.999;
const ADAM_EPSILON = 1e-8;

export function createOptimizerMemory(parameterCount: number): OptimizerMemory {
  return {
    firstMoment: new Float64Array(parameterCount),
    secondMoment: new Float64Array(parameterCount),
    beta1Product: 1,
    beta2Product: 1,
  };
}

const sgd: Optimizer = (parameters, gradient, memory, { learningRate }) => ({
  parameters: parameters.map((p, i) => p - learningRate * gradient[i]),
  memory,
});

/** PyTorch convention: the learning rate scales the velocity, not the incoming gradient. */
const momentum: Optimizer = (parameters, gradient, memory, settings) => {
  const velocity = memory.firstMoment.map((v, i) => settings.momentum * v + gradient[i]);
  return {
    parameters: parameters.map((p, i) => p - settings.learningRate * velocity[i]),
    memory: { ...memory, firstMoment: velocity },
  };
};

const adam: Optimizer = (parameters, gradient, memory, settings) => {
  const beta1 = settings.momentum;
  const beta1Product = memory.beta1Product * beta1;
  const beta2Product = memory.beta2Product * ADAM_BETA2;
  const firstMoment = memory.firstMoment.map((m, i) => beta1 * m + (1 - beta1) * gradient[i]);
  const secondMoment = memory.secondMoment.map(
    (s, i) => ADAM_BETA2 * s + (1 - ADAM_BETA2) * gradient[i] * gradient[i],
  );
  const firstCorrection = 1 - beta1Product;
  const secondCorrection = 1 - beta2Product;

  return {
    parameters: parameters.map((p, i) => {
      const mean = firstMoment[i] / firstCorrection;
      const scale = Math.sqrt(secondMoment[i] / secondCorrection) + ADAM_EPSILON;
      return p - (settings.learningRate * mean) / scale;
    }),
    memory: { firstMoment, secondMoment, beta1Product, beta2Product },
  };
};

export const optimizers: Record<OptimizerName, Optimizer> = { sgd, momentum, adam };
