import { log1p } from './maths';
import type { Surface } from './surfaces/surface';

const SAMPLES_PER_SIDE = 129;

/** Turns a true loss into a height for drawing. For display only. */
export type HeightScale = (loss: number) => number;

/**
 * A scale from 0 at the lowest loss to 1 at the highest. It always rises with the loss. A small
 * softness compresses tall peaks strongly, and a large one is close to a straight line.
 */
export function createHeightScale(lowest: number, highest: number, softness: number): HeightScale {
  const top = log1p((highest - lowest) / softness);
  return (loss) => log1p(Math.max(0, loss - lowest) / softness) / top;
}

/** The scale of a surface whose valleys reach 0. Its highest point is found by sampling. */
export function createDisplayHeight(surface: Surface, softness: number): HeightScale {
  return createHeightScale(0, sampleHighestLoss(surface), softness);
}

function sampleHighestLoss({ domain, value }: Surface): number {
  const { xMin, xMax, yMin, yMax } = domain;
  let highest = 0;
  for (let row = 0; row < SAMPLES_PER_SIDE; row++) {
    const y = yMin + ((yMax - yMin) * row) / (SAMPLES_PER_SIDE - 1);
    for (let column = 0; column < SAMPLES_PER_SIDE; column++) {
      const x = xMin + ((xMax - xMin) * column) / (SAMPLES_PER_SIDE - 1);
      highest = Math.max(highest, value(x, y));
    }
  }
  return highest;
}
