import type { Random } from '../random';
import type { Point, Surface } from '../surfaces/surface';

/** The slope a racer measures at a point when it looks at a batch of this size. */
export type MeasuredSlope = (position: Point, batchSize: number) => Point;

/** What makes a measured slope differ from the true one. */
export type Randomness =
  /** Stands in for batches on a formula. `spread` is the standard deviation at batch size 1. */
  | { readonly kind: 'noise'; readonly spread: number }
  /** Real samples. `draw` shuffles the dataset once and returns slopes that use this order. */
  | { readonly kind: 'batches'; readonly draw: (random: Random) => MeasuredSlope };

/** Draws the randomness of one step. All racers share it, so none of them is luckier. */
export function drawStep(
  randomness: Randomness,
  { gradient }: Surface,
  random: Random,
): MeasuredSlope {
  if (randomness.kind === 'batches') return randomness.draw(random);
  const noise = { x: random.normal(), y: random.normal() };
  return ({ x, y }, batchSize) => {
    const slope = gradient(x, y);
    const scale = randomness.spread / Math.sqrt(batchSize);
    return { x: slope.x + scale * noise.x, y: slope.y + scale * noise.y };
  };
}
