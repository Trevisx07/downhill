import { pow } from '../maths';
import type { OptimizerName } from '../optimizers';
import { estimateCurvature, largestEigenvalue } from '../race/grip';
import type { RacerSettings, Range } from '../race/settings';
import type { Surface } from '../surfaces/surface';
import type { GridPass } from './loss-grid';

/** Everything about a race that depends on how steep and how curved the ground is. */
export interface Tuning {
  readonly learningRateRange: Range;
  readonly playerSettings: RacerSettings;
  readonly ghostSettings: Readonly<Record<OptimizerName, RacerSettings>>;
}

const CURVATURE_SAMPLES_PER_SIDE = 6;
const STEEP_SHARE = 0.9;

/**
 * Learning rates as multiples of 1 / lambda, where lambda is the curvature that only a tenth of
 * the map exceeds. Plain gradient descent starts to bounce there at 2 / lambda.
 */
const RATES = { min: 1e-4, max: 1, sgd: 0.04, momentum: 0.005 };
/**
 * Where the player's slider starts, as a share of its length. It is low on purpose: a ball that
 * nobody steers should hardly ever reach the valley in time.
 */
const PLAYER_START = 0.24;
/** Adam takes steps of about this share of the map's width, whatever the slope. */
const ADAM_STEP_SHARE = 0.0007;
const GHOST_BATCH = 32;
const GHOST_MOMENTUM = 0.9;

/** The target is the lowest loss plus a margin, so that about this share of the map counts. */
const TARGET_SHARE = 0.008;
const TARGET_MARGIN: Range = { min: 0.01, max: 0.1 };

export function tuneRace(surface: Surface): Tuning {
  const { xMin, xMax } = surface.domain;
  const unit = 1 / findSteepCurvature(surface);
  const learningRateRange = { min: RATES.min * unit, max: RATES.max * unit };
  const { min, max } = learningRateRange;
  return {
    learningRateRange,
    playerSettings: {
      learningRate: min * pow(max / min, PLAYER_START),
      momentum: 0.8,
      batchSize: GHOST_BATCH,
    },
    ghostSettings: {
      sgd: { learningRate: RATES.sgd * unit, momentum: 0, batchSize: GHOST_BATCH },
      momentum: {
        learningRate: RATES.momentum * unit,
        momentum: GHOST_MOMENTUM,
        batchSize: GHOST_BATCH,
      },
      adam: {
        learningRate: ADAM_STEP_SHARE * (xMax - xMin),
        momentum: GHOST_MOMENTUM,
        batchSize: GHOST_BATCH,
      },
    },
  };
}

/** The lowest loss of the slice plus a small margin that suits the width of the valley. */
export function chooseTarget(lowest: number, { losses }: GridPass): number {
  const sorted = losses.toSorted();
  const margin = sorted[Math.floor(TARGET_SHARE * sorted.length)] - lowest;
  return lowest + Math.min(TARGET_MARGIN.max, Math.max(TARGET_MARGIN.min, margin));
}

function findSteepCurvature(surface: Surface): number {
  const { xMin, xMax, yMin, yMax } = surface.domain;
  const shareOf = (i: number) => (i + 0.5) / CURVATURE_SAMPLES_PER_SIDE;
  const curvatures: number[] = [];
  for (let row = 0; row < CURVATURE_SAMPLES_PER_SIDE; row++) {
    for (let column = 0; column < CURVATURE_SAMPLES_PER_SIDE; column++) {
      const x = xMin + (xMax - xMin) * shareOf(column);
      const y = yMin + (yMax - yMin) * shareOf(row);
      curvatures.push(largestEigenvalue(estimateCurvature(surface, { x, y })));
    }
  }
  curvatures.sort((a, b) => a - b);
  return curvatures[Math.floor(STEEP_SHARE * curvatures.length)];
}
