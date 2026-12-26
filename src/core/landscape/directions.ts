import { type LayerLayout, layOutLayers } from '../network/layout';
import type { Random } from '../random';

/**
 * A random Gaussian direction in weight space, normalized as in Li et al. 2018, "Visualizing the
 * Loss Landscape of Neural Nets". There a filter is one group of weights that feeds one output.
 * In our network that is one neuron, so each neuron's incoming weights are scaled to the length
 * of the same group in the trained network.
 *
 * The paper gives biases a zero direction, or treats them as part of the group. We count a bias
 * as one more incoming weight of its neuron, because it moves the same decision line and would
 * otherwise never change anywhere on the map.
 */
export function createFilterNormalizedDirection(
  trained: Float64Array,
  layerSizes: readonly number[],
  random: Random,
): Float64Array {
  const direction = trained.map(() => random.normal());
  for (const layer of layOutLayers(layerSizes)) {
    for (let neuron = 0; neuron < layer.outputs; neuron++) {
      const group = listIncoming(layer, neuron);
      const scale = measureLength(trained, group) / measureLength(direction, group);
      for (const i of group) direction[i] *= scale;
    }
  }
  return direction;
}

/** Where one neuron's incoming weights and its bias sit in the flat parameter array. */
export function listIncoming(
  { inputs, outputs, weightsStart, biasesStart }: LayerLayout,
  neuron: number,
): number[] {
  const weights = Array.from({ length: inputs }, (_, i) => weightsStart + i * outputs + neuron);
  return [...weights, biasesStart + neuron];
}

function measureLength(values: Float64Array, group: readonly number[]): number {
  let total = 0;
  for (const i of group) total += values[i] * values[i];
  return Math.sqrt(total);
}
