import type { Dataset } from '../core/datasets';
import { measureAccuracy } from '../core/landscape/mountain';
import { exp } from '../core/maths';
import { createForwardPass } from '../core/network/forward-pass';

export type { Dataset } from '../core/datasets';

/** What a network makes of its dataset, ready to draw. */
export interface NetworkPicture {
  readonly dataset: Dataset;
  /** The picture covers -reach to reach on both axes. */
  readonly reach: number;
  /** Cells per side. */
  readonly size: number;
  /** The chance the network gives to class 1, row by row, from the lowest y up. */
  readonly chances: Float32Array;
  /** Share of the dataset on the right side, from 0 to 1. */
  readonly accuracy: number;
}

const SIZE = 48;
/** Space around the outermost point, as a share of its distance. */
const MARGIN = 1.08;

/** A network on its way through training. */
export interface TrainingFrame {
  readonly step: number;
  readonly loss: number;
  readonly paint: () => NetworkPicture;
}

/** Builds a function that shows the same dataset under any weights. */
export function createNetworkPainter(
  dataset: Dataset,
): (parameters: Float64Array) => NetworkPicture {
  const reach = MARGIN * Math.max(...dataset.points.map(Math.abs));
  const cells = new Float64Array(2 * SIZE * SIZE);
  for (let cell = 0; cell < SIZE * SIZE; cell++) {
    cells[2 * cell] = toPlace(cell % SIZE, reach);
    cells[2 * cell + 1] = toPlace(Math.floor(cell / SIZE), reach);
  }
  const findLogits = createForwardPass(cells);
  return (parameters) => ({
    dataset,
    reach,
    size: SIZE,
    chances: Float32Array.from(findLogits(parameters), (logit) => 1 / (1 + exp(-logit))),
    accuracy: measureAccuracy(parameters, dataset),
  });
}

function toPlace(line: number, reach: number): number {
  return reach * ((2 * (line + 0.5)) / SIZE - 1);
}
