import { pow } from '../maths';
import type { Level } from '../race/levels';
import { Race } from '../race/race';
import type { Racer } from '../race/racer';
import type { RacerSettings } from '../race/settings';
import type { Lowest } from './survey';
import type { GridPass } from './loss-grid';

/** Why a map is turned down. */
export type MapFault =
  /** The network did not learn the dataset. */
  | 'untrained'
  /** The lowest point is too close to the edge. */
  | 'edge'
  /** There is hardly any height between the valley and the peaks. */
  | 'flat'
  /** The part of the map that counts as the valley is too small to find. */
  | 'narrow'
  /** The finished grid has a deeper point than the one with the flag. */
  | 'hidden'
  /** No start point lets the scripted player win while every ghost stays on the map. */
  | 'unfair';

const LOWEST_ACCURACY = 0.9;
const VALLEY_EDGE = 0.12;
/** The highest loss must be at least this many times the target. */
const LEAST_RELIEF = 20;
const SMALLEST_VALLEY_SHARE = 0.002;

export function checkTraining(accuracy: number): MapFault | null {
  return accuracy < LOWEST_ACCURACY ? 'untrained' : null;
}

export function checkShape(
  { surface: { domain }, targetLoss }: Pick<Level, 'surface' | 'targetLoss'>,
  { point }: Lowest,
  { losses }: GridPass,
): MapFault | null {
  const { xMin, xMax, yMin, yMax } = domain;
  const edge = VALLEY_EDGE * (xMax - xMin);
  const isInside =
    point.x > xMin + edge &&
    point.x < xMax - edge &&
    point.y > yMin + edge &&
    point.y < yMax - edge;
  if (!isInside) return 'edge';
  if (Math.max(...losses) < LEAST_RELIEF * targetLoss) return 'flat';
  const share = losses.filter((loss) => loss <= targetLoss).length / losses.length;
  return share < SMALLEST_VALLEY_SHARE ? 'narrow' : null;
}

/** How often the scripted player looks at the race. */
export const STEPS_PER_LOOK = 15;
/** The seeds of the test races. */
const TEST_RACES = [1, 2];

/** A plan that needs longer than this crawls over nearly flat ground, which is dull to play. */
const MOST_STEPS_TO_WIN = 500;

/**
 * Runs a few whole races and pauses after every look. A race that is already lost ends at once,
 * because most of the time for a bad map would go into watching it. A fair map returns its pace,
 * which is how many steps the scripted player needs on average.
 */
export function* checkRaces(level: Level): Generator<void, 'unfair' | number> {
  let totalSteps = 0;
  for (const seed of TEST_RACES) {
    const race = new Race(level, seed);
    while (!race.isFinished) {
      if (race.player.status === 'running') {
        race.setPlayerSettings(playScript(race.player, level));
      }
      for (let step = 0; step < STEPS_PER_LOOK; step++) race.advance();
      const isTooSlow = race.player.status === 'running' && race.step >= MOST_STEPS_TO_WIN;
      if (isTooSlow || isLost(race.racers)) return 'unfair';
      yield;
    }
    totalSteps += race.player.steps;
  }
  return totalSteps / TEST_RACES.length;
}

/** True once a racer has left the map, or a ghost has reached the valley before the player. */
function isLost([player, ...ghosts]: readonly Racer[]): boolean {
  if ([player, ...ghosts].some(({ status }) => status === 'escaped')) return true;
  return ghosts.some(
    ({ status, steps }) =>
      status === 'converged' && (player.status === 'running' || steps <= player.steps),
  );
}

/** Close to the valley means a loss of at most this many targets. */
const CLOSE_FACTOR = 5;

/** A simple plan anyone could follow: hurry with momentum, then steady the ball to settle. */
export function playScript(
  { loss }: Racer,
  { learningRateRange: { min, max }, targetLoss }: Level,
): RacerSettings {
  const rateAt = (share: number) => min * pow(max / min, share);
  return loss > CLOSE_FACTOR * targetLoss
    ? { learningRate: rateAt(0.5), momentum: 0.9, batchSize: 64 }
    : { learningRate: rateAt(0.5), momentum: 0.8, batchSize: 256 };
}
