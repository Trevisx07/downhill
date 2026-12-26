import type { Domain, Point } from '../surfaces/surface';

/** Samples per side of a finished grid. */
export const GRID_SIZE = 128;
/** Every pass reads the lines this far apart, plus the last one, and skips what is known. */
export type PassStride = 8 | 4 | 2 | 1;

/**
 * True losses on a square grid that fills up from coarse to fine. Rows run from yMin to yMax and
 * columns from xMin to xMax, with the first and last ones exactly on the edges.
 */
export class LossGrid {
  readonly domain: Domain;
  /** Row by row, with NaN where nothing has been read yet. */
  readonly #losses = new Float64Array(GRID_SIZE * GRID_SIZE).fill(Number.NaN);
  readonly #lossAt: (x: number, y: number) => number;

  constructor(domain: Domain, lossAt: (x: number, y: number) => number) {
    this.domain = domain;
    this.#lossAt = lossAt;
  }

  /** Reads one pass. After every row it reports the finished share of the pass. */
  *fill(stride: PassStride): Generator<number, void> {
    const lines = listLines(stride);
    for (const [i, row] of lines.entries()) {
      for (const column of lines) {
        const cell = row * GRID_SIZE + column;
        if (!Number.isNaN(this.#losses[cell])) continue;
        const { x, y } = this.pointAt(row, column);
        this.#losses[cell] = this.#lossAt(x, y);
      }
      yield (i + 1) / lines.length;
    }
  }

  /** Adds a whole row that was read somewhere else. */
  addRow({ row, losses }: GridRow): void {
    this.#losses.set(losses, row * GRID_SIZE);
  }

  pointAt(row: number, column: number): Point {
    const { xMin, xMax, yMin, yMax } = this.domain;
    return {
      x: xMin + ((xMax - xMin) * column) / (GRID_SIZE - 1),
      y: yMin + ((yMax - yMin) * row) / (GRID_SIZE - 1),
    };
  }

  /** The losses of a finished pass, with the positions of its lines. */
  read(stride: PassStride): GridPass {
    const lines = listLines(stride);
    const losses = new Float64Array(lines.length * lines.length);
    lines.forEach((row, i) => {
      lines.forEach((column, j) => {
        losses[i * lines.length + j] = this.#losses[row * GRID_SIZE + column];
      });
    });
    return { lines, losses };
  }
}

/** All losses along one row of the finest pass. */
export interface GridRow {
  readonly row: number;
  readonly losses: Float64Array<ArrayBuffer>;
}

/**
 * Reads whole rows from the last one up, while someone else fills the same grid from the first
 * one down. Every loss depends only on its place, so it does not matter who reads it.
 */
export function* readRowsFromEnd(
  domain: Domain,
  lossAt: (x: number, y: number) => number,
): Generator<GridRow, void> {
  const grid = new LossGrid(domain, lossAt);
  for (let row = GRID_SIZE - 1; row >= 0; row--) {
    const losses = new Float64Array(GRID_SIZE);
    for (let column = 0; column < GRID_SIZE; column++) {
      const { x, y } = grid.pointAt(row, column);
      losses[column] = lossAt(x, y);
    }
    yield { row, losses };
  }
}

export interface GridPass {
  /** Grid rows, which are also the columns. The gap before the last one can be shorter. */
  readonly lines: readonly number[];
  /** Row by row. */
  readonly losses: Float64Array;
}

function listLines(stride: PassStride): number[] {
  const last = GRID_SIZE - 1;
  const lines: number[] = [];
  for (let line = 0; line < last; line += stride) lines.push(line);
  return [...lines, last];
}
