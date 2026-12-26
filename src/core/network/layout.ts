export const DEFAULT_LAYER_SIZES: readonly number[] = [2, 16, 16, 1];

/** Where one layer's weights (inputs x outputs) and biases sit in the flat parameter array. */
export interface LayerLayout {
  readonly inputs: number;
  readonly outputs: number;
  readonly weightsStart: number;
  readonly biasesStart: number;
  readonly end: number;
}

export function layOutLayers(layerSizes: readonly number[]): LayerLayout[] {
  const layers: LayerLayout[] = [];
  let weightsStart = 0;
  for (let i = 1; i < layerSizes.length; i++) {
    const inputs = layerSizes[i - 1];
    const outputs = layerSizes[i];
    const biasesStart = weightsStart + inputs * outputs;
    const end = biasesStart + outputs;
    layers.push({ inputs, outputs, weightsStart, biasesStart, end });
    weightsStart = end;
  }
  return layers;
}

export function countParameters(layerSizes: readonly number[]): number {
  return layOutLayers(layerSizes).at(-1)?.end ?? 0;
}
