import { FixedStepClock } from '../core/race/fixed-step-clock';
import { Race, type RaceOptions } from '../core/race/race';
import type { RacerSettings } from '../core/race/settings';
import { GripGauge, readGrip } from './grip-gauge';
import type { Course } from './levels';
import { LossHistory } from './loss-history';
import { ProgressMonitor } from './progress-monitor';

/** Steps before an escape whose grip load explains it. */
const RECENT_STEPS = 40;

/** One race with everything that watches it. */
export class Session {
  readonly course: Course;
  readonly race: Race;
  readonly history: LossHistory;
  readonly monitor: ProgressMonitor;
  readonly gauge = new GripGauge();
  readonly #clock = new FixedStepClock();
  readonly #recentLoads: number[] = [];
  readonly #onStep: (race: Race) => void;
  /** Steps in every frame of the fast finish, or 0 before it. */
  #fastSteps = 0;
  #load: number;

  constructor(course: Course, seed: number, options: RaceOptions, onStep: (race: Race) => void) {
    const level = course.race;
    this.course = course;
    this.race = new Race(level, seed, options);
    this.history = new LossHistory(this.race.racers, level.stepLimit);
    this.monitor = new ProgressMonitor(level);
    this.#onStep = onStep;
    this.#load = readGrip(this.race.player, level).load;
  }

  /** How far time has moved towards the next step, from 0 to 1. */
  get progress(): number {
    return this.#clock.progress;
  }

  /** The highest grip load of the last moments. */
  get highestRecentLoad(): number {
    return Math.max(0, ...this.#recentLoads);
  }

  setSettings(settings: RacerSettings): void {
    this.race.setPlayerSettings(settings);
    this.#load = readGrip({ ...this.race.player, settings }, this.race.level).load;
  }

  /** Lets the grip meter follow the sliders while nobody moves. */
  wait(elapsedSeconds: number): void {
    this.gauge.update(this.#load, elapsedSeconds);
  }

  run(elapsedSeconds: number): void {
    for (let steps = this.#clock.tick(elapsedSeconds); steps > 0; steps--) this.#advance();
    this.gauge.update(this.#load, elapsedSeconds);
  }

  /** Lets the ghosts hurry, so that their whole race is over within this many frames. */
  runFast(frames: number): void {
    const { step, level } = this.race;
    if (this.#fastSteps === 0) this.#fastSteps = Math.ceil((level.stepLimit - step) / frames);
    for (let i = 0; i < this.#fastSteps && !this.race.isFinished; i++) this.#advance();
  }

  /** Runs without waiting for the clock. */
  runUntil(isDone: () => boolean): void {
    while (!isDone()) this.#advance();
  }

  #advance(): void {
    const { race } = this;
    const wasRunning = !race.isPlayerDone;
    race.advance();
    this.history.record(race.racers);
    this.#onStep(race);
    if (!wasRunning) return;
    const { player, level } = race;
    if (player.status === 'escaped') {
      this.gauge.leaveMap();
      return;
    }
    const grip = readGrip(player, level);
    this.monitor.observe(player, grip);
    this.#load = grip.load;
    this.#recentLoads.push(grip.load);
    if (this.#recentLoads.length > RECENT_STEPS) this.#recentLoads.shift();
  }
}
