import { describe, expect, it } from 'vitest';
import type { RacerSettings } from '../../src/core/race/settings';
import { Race } from '../../src/core/race/race';
import { GripGauge, readGrip } from '../../src/game/grip-gauge';
import { ProgressMonitor, type Trouble } from '../../src/game/progress-monitor';
import { describeRun } from '../../src/game/result';
import { createTestRacer as racer, getFormula } from './helpers';

const SEEDS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

/** Every hint shown over a race with fixed settings, one per step. */
function collectHints(id: string, seed: number, settings: Partial<RacerSettings>) {
  const level = getFormula(id);
  const race = new Race(level, seed);
  race.setPlayerSettings({ ...level.playerSettings, ...settings });
  const monitor = new ProgressMonitor(level);
  const hints: (Trouble | null)[] = [];
  while (!race.isFinished && race.player.status === 'running') {
    race.advance();
    monitor.observe(race.player, readGrip(race.player, level));
    hints.push(monitor.trouble);
  }
  return hints;
}

describe('hints', () => {
  it('notices a local dip within six seconds, and never calls it anything else', () => {
    for (const seed of SEEDS) {
      const hints = collectHints('rastrigin', seed, {});
      expect(hints.indexOf('dip')).toBeGreaterThan(0);
      expect(hints.indexOf('dip')).toBeLessThan(360);
      expect(new Set(hints)).toEqual(new Set([null, 'dip']));
    }
  });

  it('gives advice that works: the first dip holds a large batch, and a small one leaves it', () => {
    const level = getFormula('rastrigin');
    for (const seed of SEEDS) {
      const leavesFirstDip = (batchSize: number) => {
        const race = new Race(level, seed);
        race.setPlayerSettings({ ...level.playerSettings, batchSize });
        while (!race.isFinished) {
          race.advance();
          const { x, y } = race.player.position;
          if (race.step > 60 && Math.hypot(x - 2, y + 2) > 0.7) return true;
        }
        return false;
      };
      expect(leavesFirstDip(32)).toBe(false);
      expect(leavesFirstDip(2)).toBe(true);
    }
  });

  it('drops the dip advice on the very step the ball gets out', () => {
    const level = getFormula('rastrigin');
    const monitor = new ProgressMonitor(level);
    const observeAt = (x: number, y: number) => {
      const player = racer('player', { position: { x, y }, loss: level.surface.value(x, y) });
      monitor.observe(player, readGrip(player, level));
    };
    for (let step = 0; step < 300; step++) observeAt(1.99, -1.99);
    expect(monitor.trouble).toBe('dip');
    observeAt(2.3, -1.99);
    expect(monitor.trouble).toBe('dip');
    observeAt(2.99, -1.99);
    expect(monitor.trouble).toBeNull();
  });

  it('stays quiet during a good run', () => {
    for (const seed of SEEDS) {
      const good = { learningRate: 0.0003, momentum: 0.8 };
      expect(new Set(collectHints('himmelblau', seed, good))).toEqual(new Set([null]));
    }
  });

  it('calls a crawl slow, and never a dip, where there are no local dips', () => {
    for (const seed of SEEDS) {
      const hints = collectHints('rosenbrock', seed, { learningRate: 0.0001, momentum: 0 });
      expect(hints).toContain('slow');
      expect(hints).not.toContain('dip');
    }
  });

  it('sees when the learning rate is too high to settle', () => {
    for (const seed of SEEDS) {
      const hints = collectHints('himmelblau', seed, { learningRate: 0.02, momentum: 0 });
      expect(hints.some((hint) => hint === 'slipping' || hint === 'restless')).toBe(true);
    }
  });
});

describe('verdict', () => {
  const sgd = racer('sgd', { status: 'converged', steps: 900 });

  it('names the lead or the racer that won', () => {
    const player = racer('player', { status: 'converged', steps: 500 });
    expect(describeRun([player, sgd], null, 0, false)).toEqual({
      kind: 'win',
      steps: 500,
      lead: { racer: 'sgd', steps: 400 },
    });
    expect(describeRun([player, racer('sgd', {})], null, 0, false)).toMatchObject({ lead: null });
    const adam = racer('adam', { status: 'converged', steps: 450 });
    expect(describeRun([player, sgd, adam], null, 0, false)).toEqual({
      kind: 'beaten',
      steps: 500,
      behind: { racer: 'adam', steps: 50 },
    });
  });

  it('explains a run that did not finish', () => {
    const escaped = racer('player', { status: 'escaped', steps: 88 });
    expect(describeRun([escaped, sgd], 'dip', 3, false)).toEqual({
      kind: 'escaped',
      steps: 88,
      load: 3,
    });
    const player = racer('player', { loss: 8 });
    expect(describeRun([player, sgd], 'dip', 0, false)).toEqual({ kind: 'dip', loss: 8 });
    expect(describeRun([player, sgd], 'slipping', 0, false).kind).toBe('restless');
    expect(describeRun([player, sgd], 'slow', 0, false).kind).toBe('slow');
    expect(describeRun([player, sgd], null, 0, true).kind).toBe('slow');
    expect(describeRun([player, sgd], null, 0, false).kind).toBe('unfinished');
  });
});

describe('grip gauge', () => {
  it('settles on a steady load and shows the right zone', () => {
    const gauge = new GripGauge();
    for (const [load, zone] of [
      [0.3, 'calm'],
      [0.85, 'near'],
      [1.2, 'slipping'],
      [0, 'calm'],
    ] as const) {
      for (let frame = 0; frame < 120; frame++) gauge.update(load, 1 / 60);
      expect(gauge.load).toBeCloseTo(load, 3);
      expect(gauge.zone).toBe(zone);
    }
  });

  it('does not flicker when the load jumps around a border', () => {
    const gauge = new GripGauge();
    for (let frame = 0; frame < 120; frame++) gauge.update(1, 1 / 60);
    let changes = 0;
    let zone = gauge.zone;
    for (let frame = 0; frame < 600; frame++) {
      gauge.update(1 + 0.15 * (frame % 2 === 0 ? 1 : -1), 1 / 60);
      if (gauge.zone !== zone) changes++;
      zone = gauge.zone;
    }
    expect(changes).toBeLessThanOrEqual(1);
  });

  it('holds a slip long enough to read, even when the ball lands on easy ground', () => {
    const gauge = new GripGauge();
    for (let frame = 0; frame < 12; frame++) gauge.update(3, 1 / 60);
    expect(gauge.zone).toBe('slipping');
    let heldFrames = 0;
    for (; gauge.zone === 'slipping' && heldFrames < 600; heldFrames++) gauge.update(0, 1 / 60);
    expect(heldFrames / 60).toBeGreaterThan(0.75);
    expect(heldFrames / 60).toBeLessThan(1.5);
    expect(gauge.zone).toBe('calm');
  });

  it('says off the map after an escape, whatever comes later', () => {
    const gauge = new GripGauge();
    gauge.update(0.1, 1 / 60);
    gauge.leaveMap();
    for (let frame = 0; frame < 300; frame++) gauge.update(0, 1 / 60);
    expect(gauge.zone).toBe('offMap');
  });

  it('caps a huge load, so the meter comes back quickly', () => {
    const gauge = new GripGauge();
    for (let frame = 0; frame < 60; frame++) gauge.update(1e6, 1 / 60);
    for (let frame = 0; frame < 60; frame++) gauge.update(0, 1 / 60);
    expect(gauge.zone).toBe('calm');
  });
});
