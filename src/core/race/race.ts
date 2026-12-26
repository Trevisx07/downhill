import { NumberHash } from '../hash';
import { OPTIMIZER_NAMES } from '../optimizers';
import { Random } from '../random';
import type { Level } from './levels';
import { type Racer, type RacerStatus, advanceRacer, createRacer } from './racer';
import { drawStep } from './randomness';
import { type RacerSettings, limitSettings } from './settings';

/** The player's settings from this step on. Step 0 is the first step of the race. */
export interface InputChange {
  readonly step: number;
  readonly settings: RacerSettings;
}

/** A run that was played before. A level, a seed and this are enough to repeat it exactly. */
export interface RecordedRun {
  readonly inputs: readonly InputChange[];
  /** Steps the run took. After that its racer stands still. */
  readonly steps: number;
}

export interface RaceOptions {
  /** Repeats this run in place of the player. */
  readonly replay?: RecordedRun;
  /** Adds this run as one more racer. */
  readonly rival?: RecordedRun;
}

/** A racer that is steered by recorded settings, or by ones that are recorded as they come. */
class Driver {
  readonly inputs = new Map<number, RacerSettings>();
  racer: Racer;

  constructor(
    id: 'player' | 'rival',
    readonly level: Level,
    readonly lastStep: number,
    inputs: readonly InputChange[],
  ) {
    this.racer = createRacer(id, 'momentum', level.playerSettings, level);
    for (const { step, settings } of inputs) this.record(step, settings);
  }

  record(step: number, settings: RacerSettings): void {
    this.inputs.set(step, limitSettings(settings, this.level.learningRateRange));
  }

  advance(step: number, measureSlope: ReturnType<typeof drawStep>): void {
    if (step >= this.lastStep) return;
    const settings = this.inputs.get(step);
    if (settings) this.racer = { ...this.racer, settings };
    this.racer = advanceRacer(this.racer, this.level, measureSlope);
  }
}

/**
 * One player and three ghosts on the same level, and sometimes a recorded rival. It only moves
 * in whole steps, so a level, a seed and the recorded inputs reproduce a run exactly.
 */
export class Race {
  readonly level: Level;
  readonly seed: number;
  readonly #isReplay: boolean;
  readonly #luck: Random;
  readonly #player: Driver;
  readonly #rival: Driver | null;
  #ghosts: readonly Racer[];
  #step = 0;

  constructor(level: Level, seed: number, { replay, rival }: RaceOptions = {}) {
    this.level = level;
    this.seed = seed;
    this.#luck = new Random(seed).stream('gradient-noise');
    this.#isReplay = replay !== undefined;
    this.#player = new Driver('player', level, replay?.steps ?? Infinity, replay?.inputs ?? []);
    this.#rival = rival ? new Driver('rival', level, rival.steps, rival.inputs) : null;
    this.#ghosts = OPTIMIZER_NAMES.map((name) =>
      createRacer(name, name, level.ghostSettings[name], level),
    );
  }

  get step(): number {
    return this.#step;
  }

  get player(): Racer {
    return this.#player.racer;
  }

  /** The player first, then the ghosts in a fixed order, then the rival if there is one. */
  get racers(): readonly Racer[] {
    const racers = [this.#player.racer, ...this.#ghosts];
    return this.#rival ? [...racers, this.#rival.racer] : racers;
  }

  get isFinished(): boolean {
    return (
      this.#step >= this.level.stepLimit || this.racers.every((racer) => racer.status !== 'running')
    );
  }

  /** True once the player has converged or escaped, or a replay has reached its end. */
  get isPlayerDone(): boolean {
    return (
      this.isFinished || this.player.status !== 'running' || this.#step >= this.#player.lastStep
    );
  }

  /** What the player has done so far. */
  get run(): RecordedRun {
    const inputs = Array.from(this.#player.inputs, ([step, settings]) => ({ step, settings }));
    return { inputs, steps: this.player.steps };
  }

  /** Takes effect on the next step. Only the last change before a step counts. */
  setPlayerSettings(settings: RacerSettings): void {
    if (this.#isReplay) throw new Error('A replay does not take new input');
    this.#player.record(this.#step, settings);
  }

  advance(): void {
    if (this.isFinished) return;
    // Drawn once and shared, so every racer meets the same luck on the same step.
    const measureSlope = drawStep(this.level.randomness, this.level.surface, this.#luck);
    this.#player.advance(this.#step, measureSlope);
    this.#rival?.advance(this.#step, measureSlope);
    this.#ghosts = this.#ghosts.map((ghost) => advanceRacer(ghost, this.level, measureSlope));
    this.#step++;
  }
}

const STATUS_NUMBERS: Readonly<Record<RacerStatus, number>> = {
  running: 0,
  converged: 1,
  escaped: 2,
};

/** A short proof of where a racer ended up. It changes with the last digit of any number. */
export function hashResult({ status, steps, loss, position }: Racer): number {
  return new NumberHash().add(STATUS_NUMBERS[status], steps, loss, position.x, position.y).value;
}

/** Repeats a run without the ghosts and returns where it ends. */
export function repeatRun(level: Level, seed: number, run: RecordedRun): Racer {
  const luck = new Random(seed).stream('gradient-noise');
  const driver = new Driver('player', level, run.steps, run.inputs);
  const steps = Math.min(run.steps, level.stepLimit);
  for (let step = 0; step < steps && driver.racer.status === 'running'; step++) {
    driver.advance(step, drawStep(level.randomness, level.surface, luck));
  }
  return driver.racer;
}
