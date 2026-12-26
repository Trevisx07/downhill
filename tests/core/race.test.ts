import { describe, expect, it } from 'vitest';
import { FixedStepClock, STEPS_PER_SECOND } from '../../src/core/race/fixed-step-clock';
import { type Level, levels } from '../../src/core/race/levels';
import { Race, type RecordedRun, hashResult, repeatRun } from '../../src/core/race/race';
import { CONVERGENCE_STEPS, type Racer } from '../../src/core/race/racer';

const [rosenbrock] = levels;
const SEEDS = Array.from({ length: 100 }, (_, seed) => seed);

/** Runs to the end and returns the racers after every step. */
function runToEnd(race: Race): (readonly Racer[])[] {
  const history: (readonly Racer[])[] = [];
  while (!race.isFinished) {
    race.advance();
    history.push(race.racers);
  }
  return history;
}

/** A level with no slope, so all movement comes from the noise. */
const flatLevel: Level = {
  ...rosenbrock,
  surface: { ...rosenbrock.surface, value: () => 1, gradient: () => ({ x: 0, y: 0 }) },
};

describe('determinism', () => {
  function playWithInput(seed: number): { race: Race; history: (readonly Racer[])[] } {
    const race = new Race(rosenbrock, seed);
    const history: (readonly Racer[])[] = [];
    race.setPlayerSettings({ learningRate: 0.0002, momentum: 0.7, batchSize: 8 });
    while (!race.isFinished) {
      if (race.step === 100) {
        race.setPlayerSettings({ learningRate: 0.0005, momentum: 0.9, batchSize: 64 });
      }
      race.advance();
      history.push(race.racers);
    }
    return { race, history };
  }

  it('gives an identical run for the same seed and inputs', () => {
    expect(playWithInput(42).history).toEqual(playWithInput(42).history);
  });

  it('gives a different run for a different seed', () => {
    expect(playWithInput(42).history).not.toEqual(playWithInput(43).history);
  });

  it('replays a run from its recorded inputs, after a trip through JSON', () => {
    const { race, history } = playWithInput(42);
    expect(race.run.inputs.map(({ step }) => step)).toEqual([0, 100]);
    const replay = JSON.parse(JSON.stringify(race.run)) as RecordedRun;
    expect(runToEnd(new Race(rosenbrock, 42, { replay }))).toEqual(history);
  });

  it('repeats a run on its own and beside a new player, with the same end', () => {
    const { race } = playWithInput(42);
    const end = repeatRun(rosenbrock, 42, race.run);
    expect(end).toEqual(race.player);
    expect(hashResult(end)).toBe(hashResult(race.player));

    const beside = new Race(rosenbrock, 42, { rival: race.run });
    beside.setPlayerSettings({ learningRate: 0.0001, momentum: 0, batchSize: 1 });
    runToEnd(beside);
    const rival = beside.racers[4];
    expect(rival).toEqual({ ...race.player, id: 'rival' });
    expect(beside.player.position).not.toEqual(rival.position);
    // The rival must not change the race for anyone else.
    expect(beside.racers.slice(1, 4)).toEqual(race.racers.slice(1, 4));
  });

  it('stops a recorded run where its player ended the race', () => {
    const race = new Race(rosenbrock, 5);
    for (let step = 0; step < 50; step++) race.advance();
    const replay = new Race(rosenbrock, 5, { replay: race.run });
    while (!replay.isPlayerDone) replay.advance();
    expect(replay.step).toBe(50);
    replay.advance();
    expect(replay.player).toEqual(race.player);
  });

  it('hashes any small change of the end differently', () => {
    const { player } = playWithInput(42).race;
    const changes = [{ loss: player.loss + 1e-16 }, { steps: player.steps + 1 }] as const;
    for (const change of changes) {
      expect(hashResult({ ...player, ...change })).not.toBe(hashResult(player));
    }
  });

  it('does not take new input during a replay', () => {
    const replay = new Race(rosenbrock, 1, { replay: { inputs: [], steps: 10 } });
    expect(() => {
      replay.setPlayerSettings(rosenbrock.playerSettings);
    }).toThrow('replay');
  });
});

describe('player settings', () => {
  it('are limited to the level range, and NaN is refused', () => {
    const race = new Race(rosenbrock, 1);
    race.setPlayerSettings({ learningRate: Infinity, momentum: -1, batchSize: 1e9 });
    expect(race.run.inputs).toEqual([
      { step: 0, settings: { learningRate: 0.01, momentum: 0, batchSize: 256 } },
    ]);
    expect(() => {
      race.setPlayerSettings({ ...rosenbrock.playerSettings, learningRate: Number.NaN });
    }).toThrow(RangeError);
  });
});

describe('gradient noise', () => {
  it('is the same for every racer: a player set up like the SGD ghost follows it exactly', () => {
    const race = new Race(rosenbrock, 3);
    race.setPlayerSettings(rosenbrock.ghostSettings.sgd);
    for (let i = 0; i < 200; i++) {
      race.advance();
      expect(race.player.position).toEqual(race.racers[1].position);
    }
  });

  it('shrinks with the square root of the batch size', () => {
    const distanceMoved = (batchSize: number) => {
      const race = new Race(flatLevel, 3);
      race.setPlayerSettings({ learningRate: 0.0001, momentum: 0, batchSize });
      race.advance();
      const { start } = flatLevel.surface;
      return Math.hypot(race.player.position.x - start.x, race.player.position.y - start.y);
    };
    expect(distanceMoved(4)).toBeGreaterThan(0);
    expect(distanceMoved(4) / distanceMoved(64)).toBeCloseTo(4, 8);
  });
});

describe('racer status', () => {
  it.each(levels)('escapes $name at the highest learning rate, with no NaN', (level) => {
    for (const seed of SEEDS) {
      const race = new Race(level, seed);
      race.setPlayerSettings({
        learningRate: level.learningRateRange.max,
        momentum: 0.9,
        batchSize: 32,
      });
      const values = runToEnd(race).flatMap(([{ position, loss }]) => [
        position.x,
        position.y,
        loss,
      ]);
      expect(race.player.status).toBe('escaped');
      expect(values.every(Number.isFinite)).toBe(true);
    }
  });

  it('stops an escaped racer on the edge of the domain', () => {
    const race = new Race(rosenbrock, 1);
    race.setPlayerSettings({ learningRate: 0.01, momentum: 0.99, batchSize: 1 });
    runToEnd(race);
    const { xMin, xMax, yMin, yMax } = rosenbrock.surface.domain;
    const { x, y } = race.player.position;
    expect(x === xMin || x === xMax || y === yMin || y === yMax).toBe(true);
  });

  it.each([Number.NaN, Infinity])('stays finite when a surface returns %d', (broken) => {
    const brokenGradient = {
      ...rosenbrock,
      surface: { ...rosenbrock.surface, gradient: () => ({ x: broken, y: 0 }) },
    };
    const race = new Race(brokenGradient, 1);
    runToEnd(race);
    for (const racer of race.racers) {
      expect(racer.status).toBe('escaped');
      expect(racer.position).toEqual(rosenbrock.surface.start);
    }
  });

  it('converges only after holding the target loss', () => {
    const { x, y } = rosenbrock.surface.minima[0];
    const level = {
      ...rosenbrock,
      randomness: { kind: 'noise', spread: 0 } as const,
      surface: { ...rosenbrock.surface, start: { x, y } },
    };
    const race = new Race(level, 1);
    for (let i = 1; i < CONVERGENCE_STEPS; i++) race.advance();
    expect(race.player.status).toBe('running');
    race.advance();
    expect(race.player.status).toBe('converged');
    expect(race.isFinished).toBe(true);
  });

  it('ends at the step limit even when nobody converges', () => {
    const race = new Race({ ...flatLevel, stepLimit: 25 }, 1);
    runToEnd(race);
    race.advance();
    expect(race.step).toBe(25);
  });
});

describe('default levels', () => {
  it.each(levels)('no ghost or default player escapes $name', (level) => {
    for (const seed of SEEDS) {
      const race = new Race(level, seed);
      while (!race.isFinished) race.advance();
      expect(race.racers.map(({ status }) => status)).not.toContain('escaped');
    }
  });
});

describe('FixedStepClock', () => {
  it.each([30, 60, 144])('runs the same number of steps at %i frames per second', (rate) => {
    const clock = new FixedStepClock();
    const seconds = 10;
    let steps = 0;
    for (let frame = 0; frame < rate * seconds; frame++) steps += clock.tick(1 / rate);
    expect(Math.abs(steps - STEPS_PER_SECOND * seconds)).toBeLessThanOrEqual(1);
  });

  it('drops a long pause', () => {
    expect(new FixedStepClock().tick(60)).toBe(STEPS_PER_SECOND / 4);
  });
});
