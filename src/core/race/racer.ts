import {
  type OptimizerMemory,
  type OptimizerName,
  createOptimizerMemory,
  optimizers,
} from '../optimizers';
import { type Domain, type Point, contains } from '../surfaces/surface';
import type { Level } from './levels';
import type { MeasuredSlope } from './randomness';
import type { RacerSettings } from './settings';

/** A rival repeats a run that someone shared. */
export type RacerId = 'player' | OptimizerName | 'rival';
export type RacerStatus = 'running' | 'converged' | 'escaped';

/** How long a racer must stay under the target loss, so rolling through does not count. */
export const CONVERGENCE_STEPS = 30;

export interface Racer {
  readonly id: RacerId;
  readonly optimizer: OptimizerName;
  readonly settings: RacerSettings;
  readonly status: RacerStatus;
  readonly position: Point;
  readonly loss: number;
  /** Steps taken. It stops counting once the racer converges or escapes. */
  readonly steps: number;
  readonly stepsUnderTarget: number;
  readonly memory: OptimizerMemory;
}

export function createRacer(
  id: RacerId,
  optimizer: OptimizerName,
  settings: RacerSettings,
  { surface }: Level,
): Racer {
  const { x, y } = surface.start;
  return {
    id,
    optimizer,
    settings,
    status: 'running',
    position: surface.start,
    loss: surface.value(x, y),
    steps: 0,
    stepsUnderTarget: 0,
    memory: createOptimizerMemory(2),
  };
}

/** Moves a racer one step. All racers get the same `measureSlope` on the same step. */
export function advanceRacer(racer: Racer, level: Level, measureSlope: MeasuredSlope): Racer {
  if (racer.status !== 'running') return racer;

  const { surface } = level;
  const { settings, position } = racer;
  const slope = measureSlope(position, settings.batchSize);
  const { parameters, memory } = optimizers[racer.optimizer](
    Float64Array.of(position.x, position.y),
    Float64Array.of(slope.x, slope.y),
    racer.memory,
    settings,
  );
  const target: Point = { x: parameters[0], y: parameters[1] };
  const steps = racer.steps + 1;

  if (!contains(surface.domain, target)) {
    const exit = findExit(position, target, surface.domain);
    const loss = surface.value(exit.x, exit.y);
    return { ...racer, status: 'escaped', position: exit, loss, steps };
  }

  const loss = surface.value(target.x, target.y);
  const stepsUnderTarget = loss <= level.targetLoss ? racer.stepsUnderTarget + 1 : 0;
  const status = stepsUnderTarget >= CONVERGENCE_STEPS ? 'converged' : 'running';
  return { ...racer, status, position: target, loss, steps, stepsUnderTarget, memory };
}

/** Where the straight path from a point inside the domain to one outside crosses the edge. */
function findExit(from: Point, to: Point, domain: Domain): Point {
  // Without a finite destination there is no path to follow, so the racer stays put.
  if (!Number.isFinite(to.x) || !Number.isFinite(to.y)) return from;

  const { xMin, xMax, yMin, yMax } = domain;
  const share = Math.min(
    shareOfPathInside(from.x, to.x, xMin, xMax),
    shareOfPathInside(from.y, to.y, yMin, yMax),
  );
  return {
    x: clamp(from.x + share * (to.x - from.x), xMin, xMax),
    y: clamp(from.y + share * (to.y - from.y), yMin, yMax),
  };
}

function shareOfPathInside(from: number, to: number, min: number, max: number): number {
  if (to > max) return (max - from) / (to - from);
  if (to < min) return (min - from) / (to - from);
  return 1;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
