import { tanh } from '../maths';
import { DEFAULT_LAYER_SIZES, layOutLayers } from './layout';

/** Inputs of one neuron that are added in a single pass over the points. */
const GROUP = 4;

/**
 * Builds a forward-only network for a fixed set of points, for trying many weight settings
 * quickly. Every neuron keeps its values for all points side by side, which is twice as fast as
 * going point by point. The returned function gives one output per point, in an array that the
 * next call overwrites.
 */
export function createForwardPass(
  points: Float64Array,
  layerSizes: readonly number[] = DEFAULT_LAYER_SIZES,
): (parameters: Float64Array) => Float64Array {
  const [inputWidth] = layerSizes;
  const count = points.length / inputWidth;
  const layers = layOutLayers(layerSizes);
  const neurons = layerSizes.map((width) =>
    Array.from({ length: width }, () => new Float64Array(count)),
  );
  points.forEach((value, i) => {
    neurons[0][i % inputWidth][Math.floor(i / inputWidth)] = value;
  });

  return (parameters) => {
    layers.forEach(({ inputs, outputs, weightsStart, biasesStart }, index) => {
      const from = neurons[index];
      neurons[index + 1].forEach((neuron, output) => {
        neuron.fill(parameters[biasesStart + output]);
        const weightOf = (input: number) => parameters[weightsStart + input * outputs + output];
        let input = 0;
        for (; input + GROUP <= inputs; input += GROUP) addFour(neuron, from, input, weightOf);
        for (; input < inputs; input++) addOne(neuron, from[input], weightOf(input));
        if (index < layers.length - 1) bend(neuron);
      });
    });
    return neurons[neurons.length - 1][0];
  };
}

function addOne(neuron: Float64Array, input: Float64Array, weight: number): void {
  for (let i = 0; i < neuron.length; i++) neuron[i] += weight * input[i];
}

/** Adds four weighted inputs at once, which saves three of four trips through memory. */
function addFour(
  neuron: Float64Array,
  inputs: readonly Float64Array[],
  first: number,
  weightOf: (input: number) => number,
): void {
  const a = inputs[first];
  const b = inputs[first + 1];
  const c = inputs[first + 2];
  const d = inputs[first + 3];
  const weightA = weightOf(first);
  const weightB = weightOf(first + 1);
  const weightC = weightOf(first + 2);
  const weightD = weightOf(first + 3);
  for (let i = 0; i < neuron.length; i++) {
    neuron[i] += weightA * a[i] + weightB * b[i] + (weightC * c[i] + weightD * d[i]);
  }
}

function bend(neuron: Float64Array): void {
  for (let i = 0; i < neuron.length; i++) neuron[i] = tanh(neuron[i]);
}
