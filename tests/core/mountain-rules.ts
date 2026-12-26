import { expect } from 'vitest';
import {
  type BuildEvent,
  type Mountain,
  type Recipe,
  type RowHelper,
  buildMountain,
  createMountainLevel,
  measureAccuracy,
} from '../../src/core/landscape/mountain';
import { type GridRow, readRowsFromEnd } from '../../src/core/landscape/loss-grid';
import { LossPlane } from '../../src/core/landscape/plane';
import { playScript } from '../../src/core/landscape/map-check';
import { findPar } from '../../src/game/medals';
import { getLevel } from '../game/helpers';
import { idle, play } from '../game/scripted-player';

export function getRecipe(id: string): Recipe {
  const { ground } = getLevel(id);
  if (ground.kind !== 'network') throw new Error(`${id} has no network`);
  return ground.recipe;
}

/** Brings this many rows whenever it is asked, like a second worker of some speed. */
export function createHelper(rowsAtOnce: number): RowHelper {
  let rows: Generator<GridRow, void> | null = null;
  return {
    start: (slice, domain) => {
      const plane = new LossPlane(slice);
      rows = readRowsFromEnd(domain, (x, y) => plane.value(x, y));
    },
    collect: () => {
      const ready: GridRow[] = [];
      while (rows && ready.length < rowsAtOnce) {
        const step = rows.next();
        if (step.done) break;
        ready.push(step.value);
      }
      return ready;
    },
    stop: () => {
      rows = null;
    },
  };
}

export function build(
  recipe: Recipe,
  seed: number,
  helper: RowHelper | null = null,
): { mountain: Mountain; events: BuildEvent[] } {
  const events: BuildEvent[] = [];
  const work = buildMountain(recipe, seed, helper);
  let step = work.next();
  while (!step.done) {
    events.push(step.value);
    step = work.next();
  }
  return { mountain: step.value, events };
}

/**
 * Builds a mountain and holds it to every rule, then builds it again with a helper of this speed.
 * Each level has its own file, so they run at once.
 */
export function checkMountain(id: string, rowsAtOnce: number): void {
  const { mountain, events } = build(getRecipe(id), 1);

  const { domain, lowest, start, targetLoss, slice, ground, retries } = mountain;
  const width = domain.xMax - domain.xMin;
  const isInside = ({ x, y }: { x: number; y: number }, margin: number) =>
    Math.min(x - domain.xMin, domain.xMax - x, y - domain.yMin, domain.yMax - y) > margin;
  expect(isInside(lowest.point, 0.12 * width)).toBe(true);
  expect(isInside(start, 0.1 * width)).toBe(true);
  expect(lowest.loss).toBeLessThanOrEqual(targetLoss - 0.0099);
  expect(measureAccuracy(slice.trained, slice.dataset)).toBeGreaterThanOrEqual(0.9);

  const level = createMountainLevel(mountain);
  expect(level.surface.value(start.x, start.y)).toBeGreaterThan(5 * targetLoss);
  expect(level.surface.value(lowest.point.x, lowest.point.y)).toBe(lowest.loss);

  expect(ground.heights.length).toBe(ground.size ** 2);
  expect(ground.heights.every((height) => height >= 0 && height <= 1.001)).toBe(true);

  // Fresh seeds, so not the races that the map was checked with.
  for (const raceSeed of [101, 102, 103]) {
    const { player, racers } = play(level, raceSeed, playScript);
    expect(player.status).toBe('converged');
    expect(racers.filter(({ status }) => status === 'escaped')).toEqual([]);
  }

  // The par is within reach, and nobody gets there by leaving the controls alone.
  const seeds = [201, 202, 203, 204, 205, 206];
  const steps = seeds.map((raceSeed) => play(level, raceSeed, playScript).player.steps);
  expect(Math.min(...steps)).toBeLessThan(findPar(mountain));
  expect(play(level, 201, idle).player.status).toBe('running');

  const kinds = events.map(({ kind }) => kind);
  expect(kinds.filter((kind) => kind === 'attempt')).toHaveLength(retries + 1);
  expect(kinds.filter((kind) => kind === 'ground').length).toBeGreaterThanOrEqual(3);

  expect(build(getRecipe(id), 1, createHelper(rowsAtOnce)).mountain).toEqual(mountain);
}
