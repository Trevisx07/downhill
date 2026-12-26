import { cos, sin } from './maths';
import type { Random } from './random';

/** Points in 2D, stored as rows of [x, y], with a 0 or 1 label for each. */
export interface Dataset {
  readonly size: number;
  readonly points: Float64Array;
  readonly labels: Float64Array;
}

/** Position on a class's curve, where `along` runs from 0 to 1. */
type Curve = (label: number, along: number) => readonly [x: number, y: number];

const INNER_CIRCLE_RADIUS = 0.5;
const SPIRAL_TURNS = 1.25;

/** Adding a curve here is all it takes to add a dataset. */
const curves = {
  moons: (label, along) => {
    const angle = Math.PI * along;
    return label === 0
      ? [cos(angle) - 0.5, sin(angle) - 0.25]
      : [0.5 - cos(angle), 0.25 - sin(angle)];
  },
  circles: (label, along) => {
    const angle = 2 * Math.PI * along;
    const radius = label === 0 ? 1 : INNER_CIRCLE_RADIUS;
    return [radius * cos(angle), radius * sin(angle)];
  },
  spirals: (label, along) => {
    const angle = 2 * Math.PI * SPIRAL_TURNS * along + Math.PI * label;
    return [along * cos(angle), along * sin(angle)];
  },
} satisfies Record<string, Curve>;

export type DatasetName = keyof typeof curves;
export const DATASET_NAMES = Object.keys(curves) as DatasetName[];

/** Labels alternate, so the two classes are always balanced. */
export function createDataset(
  name: DatasetName,
  size: number,
  noise: number,
  random: Random,
): Dataset {
  const points = new Float64Array(size * 2);
  const labels = new Float64Array(size);
  for (let i = 0; i < size; i++) {
    const label = i % 2;
    const [x, y] = curves[name](label, random.uniform());
    points[2 * i] = x + noise * random.normal();
    points[2 * i + 1] = y + noise * random.normal();
    labels[i] = label;
  }
  return { size, points, labels };
}
