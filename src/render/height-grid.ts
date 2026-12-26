import type { Domain } from '../core/surfaces/surface';

/**
 * Heights on a square grid. Rows run from yMin to yMax and columns from xMin to xMax, with
 * the first and last samples exactly on the edges. Heights are usually from 0 to about 1.
 */
export interface HeightGrid {
  /** Samples per side. */
  readonly size: number;
  readonly domain: Domain;
  readonly heights: Float32Array;
}

export function sampleHeightGrid(
  size: number,
  domain: Domain,
  heightAt: (x: number, y: number) => number,
): HeightGrid {
  const { xMin, xMax, yMin, yMax } = domain;
  const heights = new Float32Array(size * size);
  for (let row = 0; row < size; row++) {
    const y = yMin + ((yMax - yMin) * row) / (size - 1);
    for (let column = 0; column < size; column++) {
      const x = xMin + ((xMax - xMin) * column) / (size - 1);
      heights[row * size + column] = heightAt(x, y);
    }
  }
  return { size, domain, heights };
}
