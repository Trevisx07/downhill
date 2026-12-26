import { type Dataset, type DatasetName, createDataset } from '../datasets';
import { type HeightScale, createHeightScale } from '../display-height';
import { createForwardPass } from '../network/forward-pass';
import { DEFAULT_LAYER_SIZES } from '../network/layout';
import type { Level } from '../race/levels';
import { BATCH_SIZE_RANGE } from '../race/settings';
import { Random } from '../random';
import type { Domain, Point, Surface } from '../surfaces/surface';
import { createFilterNormalizedDirection } from './directions';
import { GRID_SIZE, type GridPass, type GridRow, LossGrid, type PassStride } from './loss-grid';
import { type MapFault, STEPS_PER_LOOK, checkRaces, checkShape, checkTraining } from './map-check';
import { LossPlane, type Slice } from './plane';
import { smoothGrid } from './smooth-grid';
import { type Lowest, findLowestNear, findStarts, placeWindow } from './survey';
import { STEPS_PER_REPORT, trainNetwork } from './training';
import { type Tuning, chooseTarget, tuneRace } from './tuning';

/** What a level with a real network is made from. */
export interface Recipe {
  readonly id: string;
  readonly name: string;
  readonly dataset: DatasetName;
  /** Standard deviation of the points around their curve. */
  readonly noise: number;
  /** Width of the map. At 1, the random directions are as long as the trained weights. */
  readonly width: number;
}

/** A finished map as plain data, so that it can be sent between threads. */
export interface Mountain {
  readonly recipe: Recipe;
  readonly seed: number;
  /** How many maps of this seed were turned down before this one. */
  readonly retries: number;
  readonly slice: Slice;
  readonly domain: Domain;
  readonly lowest: Lowest;
  readonly start: Point;
  readonly targetLoss: number;
  readonly tuning: Tuning;
  /** Steps that a simple plan needs to reach the valley, averaged over the test races. */
  readonly pace: number;
  readonly ground: Ground;
}

/** Heights for drawing, from 0 to 1, on an even square grid. */
export interface Ground {
  readonly size: number;
  readonly heights: Float32Array<ArrayBuffer>;
}

export type BuildEvent =
  | { readonly kind: 'attempt'; readonly retries: number; readonly dataset: Dataset }
  | {
      readonly kind: 'training';
      readonly step: number;
      readonly loss: number;
      readonly parameters: Float64Array;
    }
  /** Reading the loss, with the finished share of this pass. */
  | { readonly kind: 'survey'; readonly stride: PassStride; readonly share: number }
  /** Racing on the map to see whether it is fair. */
  | { readonly kind: 'test' }
  /** The whole map so far, at a coarse or medium resolution. The finest comes at the end. */
  | { readonly kind: 'ground'; readonly ground: Ground };

/**
 * Reads the finest rows somewhere else at the same time. Which rows it brings, and when, only
 * changes how long a build takes and never the map.
 */
export interface RowHelper {
  /** Starts on a new map and forgets the one before. */
  readonly start: (slice: Slice, domain: Domain) => void;
  /** Hands over the rows that are ready, each of them once. */
  readonly collect: () => readonly GridRow[];
  readonly stop: () => void;
}

/**
 * The search for a fair map gives up after this much work, in readings of the loss over the
 * whole dataset. It counts work and not time, so every browser gives up at the same point.
 */
const SEARCH_BUDGET = 60_000;
/** What one step costs in such readings, from timed builds. */
const TRAINING_STEP_COST = 4;
const RACE_STEP_COST = 7;
/** The checks run on this pass, so that a bad map costs little. */
const CHECK_STRIDE: PassStride = 4;
const MOST_STARTS = 3;
const STEP_LIMIT = 1200;
const HEIGHT_SOFTNESS = 0.5;
/** Mesh lines for every line of a pass. */
const MESH_DETAIL = 3;

export class NoFairMapError extends Error {
  constructor(seed: number) {
    super(`Seed ${seed} has no fair map within the search budget`);
  }
}

/** Trains a network, cuts a slice through its loss and checks that it makes a fair race. */
export function* buildMountain(
  recipe: Recipe,
  seed: number,
  helper: RowHelper | null = null,
): Generator<BuildEvent, Mountain> {
  let work = 0;
  for (let retries = 0; ; retries++) {
    const random = new Random(seed).stream(`map-${retries}`);
    const attempt = tryMap(recipe, random, retries, helper);
    let step = attempt.next();
    while (!step.done) {
      work += countSearchWork(step.value);
      if (work > SEARCH_BUDGET) throw new NoFairMapError(seed);
      yield step.value;
      step = attempt.next();
    }
    if (typeof step.value !== 'string') return { ...step.value, recipe, seed, retries };
  }
}

/** The fine passes are free, because they always cost the same and only a fair map gets them. */
export function countSearchWork(event: BuildEvent): number {
  switch (event.kind) {
    case 'training':
      return TRAINING_STEP_COST * STEPS_PER_REPORT;
    case 'survey':
      return event.stride >= CHECK_STRIDE ? GRID_SIZE / event.stride : 0;
    case 'test':
      return RACE_STEP_COST * STEPS_PER_LOOK;
    default:
      return 0;
  }
}

type MapParts = Omit<Mountain, 'recipe' | 'seed' | 'retries'>;

function* tryMap(
  recipe: Recipe,
  random: Random,
  retries: number,
  helper: RowHelper | null,
): Generator<BuildEvent, MapParts | MapFault> {
  const { noise, width } = recipe;
  const size = BATCH_SIZE_RANGE.max;
  const dataset = createDataset(recipe.dataset, size, noise, random.stream('dataset'));
  yield { kind: 'attempt', retries, dataset };
  const slice = yield* cutSlice(dataset, random);
  const trainingFault = checkTraining(measureAccuracy(slice.trained, dataset));
  if (trainingFault) return trainingFault;

  const plane = new LossPlane(slice);
  const lossAt = (x: number, y: number) => plane.value(x, y);
  const domain = placeWindow(width, random.stream('window'));
  const grid = new LossGrid(domain, lossAt);
  yield* survey(grid, 8);
  yield* survey(grid, CHECK_STRIDE);

  const coarse = grid.read(CHECK_STRIDE);
  const lowest = findLowest(grid, coarse, lossAt);
  const targetLoss = chooseTarget(lowest.loss, coarse);
  const surface = createSurface(plane, domain, lowest.point, lowest.point);
  const shapeFault = checkShape({ surface, targetLoss }, lowest, coarse);
  if (shapeFault) return shapeFault;

  helper?.start(slice, domain);
  const tuning = tuneRace(surface);
  const parts = { slice, domain, lowest, targetLoss, tuning };
  const heightOf = createGroundScale(lowest, coarse);
  const starts = findStarts(grid, coarse, lowest.point, heightOf, random.stream('start'));
  for (const start of starts.slice(0, MOST_STARTS)) {
    const race = checkRaces(createLevel(recipe, { ...parts, start }, plane));
    let test = race.next();
    while (!test.done) {
      yield { kind: 'test' };
      test = race.next();
    }
    if (test.value === 'unfair') continue;

    yield* survey(grid, 2, helper);
    yield* readPass(grid, 1, helper);
    helper?.stop();
    const finest = grid.read(1);
    if (Math.min(...finest.losses) < lowest.loss) return 'hidden';
    return { ...parts, start, pace: test.value, ground: createGround(finest, lowest) };
  }
  helper?.stop();
  return 'unfair';
}

function* cutSlice(dataset: Dataset, random: Random): Generator<BuildEvent, Slice> {
  const training = trainNetwork(dataset, random.stream('weights'));
  let report = training.next();
  while (!report.done) {
    yield { kind: 'training', ...report.value };
    report = training.next();
  }
  const { step, loss, parameters: trained } = report.value;
  yield { kind: 'training', step, loss, parameters: trained };
  const direct = (name: string) =>
    createFilterNormalizedDirection(trained, DEFAULT_LAYER_SIZES, random.stream(name));
  return { dataset, trained, directions: [direct('first-direction'), direct('second-direction')] };
}

/** Reads one pass and shows the whole map at its resolution. */
function* survey(
  grid: LossGrid,
  stride: PassStride,
  helper: RowHelper | null = null,
): Generator<BuildEvent, void> {
  yield* readPass(grid, stride, helper);
  const pass = grid.read(stride);
  yield { kind: 'ground', ground: createGround(pass, { loss: Math.min(...pass.losses) }) };
}

function* readPass(
  grid: LossGrid,
  stride: PassStride,
  helper: RowHelper | null,
): Generator<BuildEvent, void> {
  for (const share of grid.fill(stride)) {
    helper?.collect().forEach((row) => {
      grid.addRow(row);
    });
    yield { kind: 'survey', stride, share };
  }
}

function findLowest(
  grid: LossGrid,
  { lines, losses }: GridPass,
  lossAt: (x: number, y: number) => number,
): Lowest {
  const cell = losses.indexOf(Math.min(...losses));
  const lowestSample = grid.pointAt(
    lines[Math.floor(cell / lines.length)],
    lines[cell % lines.length],
  );
  const { domain } = grid;
  const firstStep = (domain.xMax - domain.xMin) / GRID_SIZE;
  const [a, b] = [lowestSample, { x: 0, y: 0 }].map((from) =>
    findLowestNear(from, firstStep, domain, lossAt),
  );
  return a.loss < b.loss ? a : b;
}

function createGroundScale({ loss }: Pick<Lowest, 'loss'>, { losses }: GridPass): HeightScale {
  return createHeightScale(loss, Math.max(...losses), HEIGHT_SOFTNESS);
}

function createGround(pass: GridPass, lowest: Pick<Lowest, 'loss'>): Ground {
  const size = MESH_DETAIL * (pass.lines.length - 1) + 1;
  const heights = pass.losses.map(createGroundScale(lowest, pass));
  return { size, heights: smoothGrid(pass.lines, heights, size) };
}

function createSurface(plane: LossPlane, domain: Domain, start: Point, valley: Point): Surface {
  return {
    domain,
    minima: [valley],
    start,
    value: (x, y) => plane.value(x, y),
    gradient: (x, y) => plane.gradient(x, y),
  };
}

function createLevel(
  { id, name }: Recipe,
  { domain, start, lowest, targetLoss, tuning }: Omit<MapParts, 'ground' | 'slice' | 'pace'>,
  plane: LossPlane,
): Level {
  return {
    ...tuning,
    id,
    name,
    surface: createSurface(plane, domain, start, lowest.point),
    randomness: { kind: 'batches', draw: (random) => plane.drawBatches(random) },
    targetLoss,
    stepLimit: STEP_LIMIT,
    heightSoftness: HEIGHT_SOFTNESS,
  };
}

/** Turns a finished map into a level. Every racer on it uses the real network. */
export function createMountainLevel(mountain: Mountain): Level {
  return createLevel(mountain.recipe, mountain, new LossPlane(mountain.slice));
}

/** The share of the dataset that the network puts on the right side. */
export function measureAccuracy(parameters: Float64Array, { points, labels }: Dataset): number {
  const logits = createForwardPass(points)(parameters);
  const right = logits.filter((logit, i) => logit > 0 === (labels[i] === 1)).length;
  return right / labels.length;
}
