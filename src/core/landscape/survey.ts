import type { Random } from '../random';
import { hypot } from '../maths';
import type { Domain, Point } from '../surfaces/surface';
import type { HeightScale } from '../display-height';
import type { GridPass, LossGrid } from './loss-grid';

export interface Lowest {
  readonly point: Point;
  readonly loss: number;
}

/** The trained point falls this far into the map, as a share of its width, on both axes. */
const NEAREST_TO_EDGE = 0.25;
/** The search for the lowest point ends at this share of the map's width. */
const FINEST_SEARCH = 1e-5;

/** Rules for a start, as shares of the map's width or of the full display height. */
const START_EDGE = 0.12;
const START_DISTANCE = { least: 0.28, most: 0.65 };
const START_HEIGHT = { least: 0.5, most: 0.92 };

/**
 * A square window that holds the trained point (0, 0) at a random place, well inside. In the
 * centre it would give the answer away.
 */
export function placeWindow(width: number, random: Random): Domain {
  const place = () => NEAREST_TO_EDGE + (1 - 2 * NEAREST_TO_EDGE) * random.uniform();
  const left = place() * width;
  const below = place() * width;
  return { xMin: -left, xMax: width - left, yMin: -below, yMax: width - below };
}

/** Walks downhill from a point in shorter and shorter steps, on the true loss. */
export function findLowestNear(
  from: Point,
  firstStep: number,
  { xMin, xMax }: Domain,
  lossAt: (x: number, y: number) => number,
): Lowest {
  let { x, y } = from;
  let loss = lossAt(x, y);
  let reach = firstStep;
  while (reach > FINEST_SEARCH * (xMax - xMin)) {
    const next = [
      { x: x + reach, y },
      { x: x - reach, y },
      { x, y: y + reach },
      { x, y: y - reach },
    ].find((point) => lossAt(point.x, point.y) < loss);
    if (next) {
      ({ x, y } = next);
      loss = lossAt(x, y);
    } else reach /= 2;
  }
  return { point: { x, y }, loss };
}

/**
 * Points from which water would run into the valley without leaving the map, not too near, not
 * too low and not on the edge. They come in random order, so the first one is a fair pick.
 */
export function findStarts(
  grid: LossGrid,
  { lines, losses }: GridPass,
  valley: Point,
  heightOf: HeightScale,
  random: Random,
): Point[] {
  const { xMin, xMax } = grid.domain;
  const width = xMax - xMin;
  const count = lines.length;
  const drains = traceWater(losses, count);
  const bottom = drains[findNearestCell(grid, lines, valley)];
  const edge = Math.ceil(START_EDGE * (count - 1));
  const starts: Point[] = [];
  for (let row = edge; row < count - edge; row++) {
    for (let column = edge; column < count - edge; column++) {
      const cell = row * count + column;
      const point = grid.pointAt(lines[row], lines[column]);
      const distance = hypot(point.x - valley.x, point.y - valley.y) / width;
      const height = heightOf(losses[cell]);
      if (
        drains[cell] === bottom &&
        isWithin(distance, START_DISTANCE) &&
        isWithin(height, START_HEIGHT)
      ) {
        starts.push(point);
      }
    }
  }
  return starts
    .map((point) => ({ point, order: random.uniform() }))
    .sort((a, b) => a.order - b.order)
    .map(({ point }) => point);
}

function findNearestCell(grid: LossGrid, lines: readonly number[], { x, y }: Point): number {
  const nearest = (distanceAt: (line: number) => number) => {
    const distances = lines.map((line) => Math.abs(distanceAt(line)));
    return distances.indexOf(Math.min(...distances));
  };
  const row = nearest((line) => grid.pointAt(line, 0).y - y);
  const column = nearest((line) => grid.pointAt(0, line).x - x);
  return row * lines.length + column;
}

function isWithin(value: number, { least, most }: { least: number; most: number }): boolean {
  return value >= least && value <= most;
}

/** For every cell, the cell where water ends up that always runs to the steepest neighbour. */
function traceWater(losses: Float64Array, count: number): Int32Array {
  const ends = new Int32Array(losses.length).fill(-1);
  const follow = (cell: number): number => {
    if (ends[cell] >= 0) return ends[cell];
    const next = findSteepestNeighbour(losses, count, cell);
    ends[cell] = next === cell ? cell : follow(next);
    return ends[cell];
  };
  for (let cell = 0; cell < losses.length; cell++) follow(cell);
  return ends;
}

function findSteepestNeighbour(losses: Float64Array, count: number, cell: number): number {
  const row = Math.floor(cell / count);
  const column = cell % count;
  let steepest = 0;
  let best = cell;
  for (let down = -1; down <= 1; down++) {
    for (let right = -1; right <= 1; right++) {
      const isInside =
        row + down >= 0 && row + down < count && column + right >= 0 && column + right < count;
      if (!isInside || (down === 0 && right === 0)) continue;
      const neighbour = cell + down * count + right;
      const drop = (losses[cell] - losses[neighbour]) / hypot(down, right);
      if (drop > steepest) {
        steepest = drop;
        best = neighbour;
      }
    }
  }
  return best;
}
