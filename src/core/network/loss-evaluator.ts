import type { Dataset } from '../datasets';
import { createForwardPass } from './forward-pass';
import { DEFAULT_LAYER_SIZES } from './layout';
import { crossEntropyFromLogit } from './tape';

/** Builds a forward-only version of the Mlp loss. It records no graph. */
export function createLossEvaluator(
  { size, points, labels }: Dataset,
  layerSizes: readonly number[] = DEFAULT_LAYER_SIZES,
): (parameters: Float64Array) => number {
  const findLogits = createForwardPass(points, layerSizes);
  return (parameters) => {
    const logits = findLogits(parameters);
    let total = 0;
    for (let i = 0; i < size; i++) total += crossEntropyFromLogit(logits[i], labels[i]);
    return total / size;
  };
}
