import { type Dataset, createDataset } from '../../src/core/datasets';
import { createFilterNormalizedDirection } from '../../src/core/landscape/directions';
import { type Mountain, type Recipe, createMountainLevel } from '../../src/core/landscape/mountain';
import { LossPlane } from '../../src/core/landscape/plane';
import { trainNetwork } from '../../src/core/landscape/training';
import { tuneRace } from '../../src/core/landscape/tuning';
import { DEFAULT_LAYER_SIZES } from '../../src/core/network/layout';
import type { Level } from '../../src/core/race/levels';
import type { Racer, RacerId } from '../../src/core/race/racer';
import { createRacer } from '../../src/core/race/racer';
import { Random } from '../../src/core/random';
import { type Course, type GameLevel, createCourse, findLevel } from '../../src/game/levels';

export function getLevel(id: string): GameLevel {
  const level = findLevel(id);
  if (!level) throw new Error(`No level ${id}`);
  return level;
}

export function getFormula(id: string): Level {
  const { ground } = getLevel(id);
  if (ground.kind !== 'formula') throw new Error(`${id} is not a formula`);
  return ground.race;
}

/** A level that is ready to race. For a real one this trains a network. */
export function getCourse(id: string): Course {
  const level = getLevel(id);
  const { ground } = level;
  if (ground.kind === 'formula') return createCourse(level, ground.race, null);
  const mountain = createQuickMountain(ground.recipe, 1);
  return createCourse(level, createMountainLevel(mountain), mountain);
}

export function createTestRacer(id: RacerId, changes: Partial<Racer>): Racer {
  const level = getFormula('himmelblau');
  const optimizer = id === 'player' || id === 'rival' ? 'momentum' : id;
  return { ...createRacer(id, optimizer, level.playerSettings, level), ...changes };
}

export function trainQuickly(dataset: Dataset, random: Random): Float64Array {
  const training = trainNetwork(dataset, random);
  let report = training.next();
  while (!report.done) report = training.next();
  return report.value.parameters;
}

const quickMountains = new Map<string, Mountain>();

/** A real trained network without the search for a fair map, which takes seconds. */
export function createQuickMountain(recipe: Recipe, seed: number): Mountain {
  const key = `${recipe.id} ${seed}`;
  const mountain = quickMountains.get(key) ?? trainMountain(recipe, seed);
  quickMountains.set(key, mountain);
  return mountain;
}

function trainMountain(recipe: Recipe, seed: number): Mountain {
  const random = new Random(seed);
  const dataset = createDataset(recipe.dataset, 256, recipe.noise, random.stream('dataset'));
  const trained = trainQuickly(dataset, random.stream('weights'));
  const direct = () => createFilterNormalizedDirection(trained, DEFAULT_LAYER_SIZES, random);
  const slice = { dataset, trained, directions: [direct(), direct()] } as const;
  const domain = { xMin: -1.5, xMax: 1.5, yMin: -1.5, yMax: 1.5 };
  const plane = new LossPlane(slice);
  const lowest = { point: { x: 0, y: 0 }, loss: plane.value(0, 0) };
  const start = { x: 0.8, y: 0.6 };
  const tuning = tuneRace({
    domain,
    start,
    minima: [lowest.point],
    value: (x, y) => plane.value(x, y),
    gradient: (x, y) => plane.gradient(x, y),
  });
  return {
    recipe,
    seed,
    retries: 0,
    slice,
    domain,
    lowest,
    start,
    targetLoss: lowest.loss + 0.05,
    tuning,
    pace: 200,
    ground: { size: 2, heights: Float32Array.of(0, 0.5, 0.5, 1) },
  };
}
