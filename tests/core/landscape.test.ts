import { describe, expect, it } from 'vitest';
import { DATASET_NAMES, createDataset } from '../../src/core/datasets';
import { createFilterNormalizedDirection, listIncoming } from '../../src/core/landscape/directions';
import { GRID_SIZE, LossGrid } from '../../src/core/landscape/loss-grid';
import { checkRaces, checkShape, checkTraining } from '../../src/core/landscape/map-check';
import { NoFairMapError, buildMountain, countSearchWork } from '../../src/core/landscape/mountain';
import { LossPlane } from '../../src/core/landscape/plane';
import { smoothGrid } from '../../src/core/landscape/smooth-grid';
import { findLowestNear, placeWindow } from '../../src/core/landscape/survey';
import { DEFAULT_LAYER_SIZES, countParameters, layOutLayers } from '../../src/core/network/layout';
import { levels } from '../../src/core/race/levels';
import { Random } from '../../src/core/random';
import { getFormula, trainQuickly } from '../game/helpers';
import { centralDifference, relativeError } from './numeric-gradient';

function createPlane(name: (typeof DATASET_NAMES)[number], seed: number) {
  const random = new Random(seed);
  const dataset = createDataset(name, 256, 0.05, random.stream('data'));
  const trained = trainQuickly(dataset, random.stream('weights'));
  const direct = () => createFilterNormalizedDirection(trained, DEFAULT_LAYER_SIZES, random);
  const slice = { dataset, trained, directions: [direct(), direct()] } as const;
  return { slice, plane: new LossPlane(slice) };
}

const length = (values: Float64Array, group: readonly number[]) =>
  Math.hypot(...group.map((i) => values[i]));

describe('filter normalization', () => {
  const { slice } = createPlane('moons', 1);
  const neurons = layOutLayers(DEFAULT_LAYER_SIZES).flatMap((layer) =>
    Array.from({ length: layer.outputs }, (_, neuron) => listIncoming(layer, neuron)),
  );

  it('gives every neuron the length of its trained weights and bias', () => {
    expect(neurons).toHaveLength(33);
    for (const direction of slice.directions) {
      for (const group of neurons) {
        expect(length(direction, group)).toBeCloseTo(length(slice.trained, group), 10);
      }
    }
  });

  it('covers each of the 337 parameters exactly once', () => {
    const covered = neurons.flat().sort((a, b) => a - b);
    expect(covered).toEqual(
      Array.from({ length: countParameters(DEFAULT_LAYER_SIZES) }, (_, i) => i),
    );
    expect(covered).toHaveLength(337);
  });
});

describe('the loss on a plane', () => {
  it.each(DATASET_NAMES)('has the slope that central differences measure on %s', (name) => {
    let worst = 0;
    for (const seed of [1, 2]) {
      const { plane } = createPlane(name, seed);
      const random = new Random(seed);
      for (let i = 0; i < 15; i++) {
        const [a, b] = [2 * random.uniform() - 1, 2 * random.uniform() - 1];
        const { x, y } = plane.gradient(a, b);
        const alongA = centralDifference((value) => plane.value(value, b), a, 1e-3);
        const alongB = centralDifference((value) => plane.value(a, value), b, 1e-3);
        worst = Math.max(worst, relativeError(x, alongA), relativeError(y, alongB));
      }
    }
    console.log(`Plane gradient on ${name}: largest relative error ${worst.toExponential(2)}`);
    expect(worst).toBeLessThan(1e-5);
  });

  it('uses real samples: all of them give the true slope, and small batches average to it', () => {
    const { plane } = createPlane('moons', 3);
    const at = { x: 0.6, y: -0.4 };
    const truth = plane.gradient(at.x, at.y);
    const random = new Random(5);
    const full = plane.drawBatches(random)(at, 256);
    expect(full.x).toBeCloseTo(truth.x, 10);
    expect(full.y).toBeCloseTo(truth.y, 10);

    const measureSpread = (batchSize: number) => {
      const draws = Array.from({ length: 800 }, () => plane.drawBatches(random)(at, batchSize).x);
      const mean = draws.reduce((sum, x) => sum + x, 0) / draws.length;
      const variance = draws.reduce((sum, x) => sum + (x - mean) ** 2, 0) / draws.length;
      return { mean, spread: Math.sqrt(variance) };
    };
    const small = measureSpread(4);
    const large = measureSpread(64);
    expect(Math.abs(small.mean - truth.x)).toBeLessThan((4 * small.spread) / Math.sqrt(800));
    expect(large.spread).toBeLessThan(small.spread / 3);
  });

  it('gives racers with the same batch size the same samples, and larger batches add to them', () => {
    const { plane, slice } = createPlane('circles', 2);
    const measure = plane.drawBatches(new Random(1));
    const at = { x: 0.3, y: 0.3 };
    expect(measure(at, 16)).toEqual(measure(at, 16));
    expect(measure(at, 16)).not.toEqual(measure(at, 17));
    expect(measure(at, 1000)).toEqual(measure(at, slice.dataset.size));
  });

  it('has the trained network at the centre', () => {
    const { plane, slice } = createPlane('spirals', 1);
    expect(plane.parametersAt(0, 0)).toEqual(slice.trained);
    expect(plane.value(0, 0)).toBeLessThan(plane.value(0.5, 0.5));
  });
});

describe('the display grid', () => {
  const domain = { xMin: -1, xMax: 2, yMin: 0, yMax: 3 };

  it('fills up from coarse to fine without reading a point twice', () => {
    let reads = 0;
    const grid = new LossGrid(domain, (x, y) => {
      reads++;
      return x + 10 * y;
    });
    for (const stride of [8, 4, 2, 1] as const) {
      const shares = [...grid.fill(stride)];
      expect(shares.at(-1)).toBe(1);
      const { lines, losses } = grid.read(stride);
      expect(losses.length).toBe(lines.length ** 2);
      expect(losses[0]).toBeCloseTo(-1, 12);
      expect(losses.at(-1)).toBeCloseTo(32, 12);
    }
    expect(reads).toBe(GRID_SIZE ** 2);
  });

  it('is smoothed through every sample without inventing bumps', () => {
    const lines = [0, 1, 2, 3, 4, 5, 7];
    const random = new Random(4);
    const values = Float64Array.from({ length: 49 }, () => random.uniform());
    const size = 3 * 6 + 1;
    const smooth = smoothGrid(lines, values, size);
    expect(smooth.length).toBe(size ** 2);
    expect(Math.min(...smooth)).toBeGreaterThanOrEqual(Math.min(...values) - 1e-6);
    expect(Math.max(...smooth)).toBeLessThanOrEqual(Math.max(...values) + 1e-6);
    expect(smooth[0]).toBeCloseTo(values[0], 6);
    expect(smooth.at(-1)).toBeCloseTo(values[48], 6);
  });

  it('keeps a steady slope steady', () => {
    const lines = Array.from({ length: 9 }, (_, i) => i);
    const values = Float64Array.from({ length: 81 }, (_, i) => (i % 9) ** 2);
    const size = 25;
    const smooth = smoothGrid(lines, values, size);
    for (let row = 0; row < size; row++) {
      for (let column = 1; column < size; column++) {
        const cell = row * size + column;
        expect(smooth[cell]).toBeGreaterThanOrEqual(smooth[cell - 1]);
      }
    }
  });
});

describe('the survey', () => {
  it('keeps the trained point well inside the map, at a different place for every seed', () => {
    const places = Array.from({ length: 200 }, (_, seed) => placeWindow(3, new Random(seed)));
    for (const { xMin, xMax, yMin, yMax } of places) {
      expect(xMax - xMin).toBeCloseTo(3, 12);
      for (const edge of [-xMin, xMax, -yMin, yMax]) expect(edge).toBeGreaterThanOrEqual(0.75);
    }
    expect(new Set(places.map(({ xMin }) => xMin)).size).toBe(200);
  });

  it('finds the bottom of a bowl', () => {
    const domain = { xMin: -1, xMax: 1, yMin: -1, yMax: 1 };
    const bowl = (x: number, y: number) => (x - 0.3) ** 2 + 2 * (y + 0.2) ** 2 + 1;
    const { point, loss } = findLowestNear({ x: -0.8, y: 0.9 }, 0.1, domain, bowl);
    expect(point.x).toBeCloseTo(0.3, 3);
    expect(point.y).toBeCloseTo(-0.2, 3);
    expect(loss).toBeCloseTo(1, 6);
  });
});

describe('map checks', () => {
  const surface = { ...levels[0].surface, domain: { xMin: 0, xMax: 10, yMin: 0, yMax: 10 } };
  const map = { surface, targetLoss: 0.1 };
  const pass = (losses: number[]) => ({ lines: [], losses: Float64Array.from(losses) });
  const centre = { point: { x: 5, y: 5 }, loss: 0 };
  const good = [0.05, ...new Array<number>(99).fill(3)];

  it('turn down a network that learned nothing', () => {
    expect(checkTraining(0.6)).toBe('untrained');
    expect(checkTraining(0.99)).toBeNull();
  });

  it('turn down a valley at the edge, a flat map and a tiny valley', () => {
    expect(checkShape(map, centre, pass(good))).toBeNull();
    expect(checkShape(map, { point: { x: 0.5, y: 5 }, loss: 0 }, pass(good))).toBe('edge');
    expect(checkShape(map, centre, pass([0.05, 1, 1, 1]))).toBe('flat');
    expect(checkShape(map, centre, pass(new Array<number>(100).fill(3)))).toBe('narrow');
  });

  it('turn down a race where a ghost leaves the map', () => {
    const [level] = levels;
    const { ghostSettings } = level;
    const wild = { ...ghostSettings.sgd, learningRate: 1 };
    const race = checkRaces({ ...level, ghostSettings: { ...ghostSettings, sgd: wild } });
    let step = race.next();
    while (!step.done) step = race.next();
    expect(step.value).toBe('unfair');
  });

  it('return the pace of the simple plan on a fair map', () => {
    const race = checkRaces(getFormula('himmelblau'));
    let step = race.next();
    while (!step.done) step = race.next();
    // On the easiest level the plan wins well before the longest race that is still fair.
    expect(step.value).toBeGreaterThan(30);
    expect(step.value).toBeLessThan(500);
  });
});

it('gives up on a recipe that can never work, always after the same work', () => {
  // At this noise the two kinds of points are one cloud.
  const recipe = { id: 'fog', name: 'Fog', dataset: 'moons', noise: 30, width: 3 } as const;
  let work = 0;
  const search = () => {
    for (const event of buildMountain(recipe, 1)) work += countSearchWork(event);
  };
  expect(search).toThrow(NoFairMapError);
  expect(work).toBe(60_000);
});
