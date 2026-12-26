import { log, pow } from '../core/maths';
import type { Level } from '../core/race/levels';
import {
  BATCH_SIZE_RANGE,
  MOMENTUM_RANGE,
  type RacerSettings,
  limitSettings,
} from '../core/race/settings';

// The interface may not import from src/core, so the rules pass this on.
export type { RacerSettings } from '../core/race/settings';

export const CONTROL_NAMES = ['learningRate', 'momentum', 'batchSize'] as const;
export type ControlName = (typeof CONTROL_NAMES)[number];

/** How a slider runs. Its positions are not always the setting itself, see toPosition. */
export interface Scale {
  readonly min: number;
  readonly max: number;
  /** Whole ticks per unit. Every setting a player can reach sits on a tick. */
  readonly ticksPerUnit: number;
  /** How far one key press moves. */
  readonly keyStep: number;
}

const SCALES: Readonly<Record<ControlName, Scale>> = {
  learningRate: { min: 0, max: 1, ticksPerUnit: 100, keyStep: 0.03 },
  momentum: { ...MOMENTUM_RANGE, ticksPerUnit: 100, keyStep: 0.05 },
  batchSize: {
    min: countDoublings(BATCH_SIZE_RANGE.min),
    max: countDoublings(BATCH_SIZE_RANGE.max),
    ticksPerUnit: 1,
    keyStep: 1,
  },
};

export function getScale(name: ControlName): Scale {
  return SCALES[name];
}

/** Slider position of a setting: a share of the log range, the value itself, or a power of 2. */
export function toPosition(name: ControlName, settings: RacerSettings, level: Level): number {
  const { min, max } = level.learningRateRange;
  switch (name) {
    case 'learningRate':
      return log(settings.learningRate / min) / log(max / min);
    case 'momentum':
      return settings.momentum;
    case 'batchSize':
      return countDoublings(settings.batchSize);
  }
}

/** The settings with one slider moved to a new position. */
export function moveControl(
  settings: RacerSettings,
  name: ControlName,
  position: number,
  level: Level,
): RacerSettings {
  return limitSettings(
    { ...settings, [name]: fromPosition(name, position, level) },
    level.learningRateRange,
  );
}

function fromPosition(name: ControlName, wanted: number, level: Level): number {
  const { ticksPerUnit } = SCALES[name];
  const position = Math.round(wanted * ticksPerUnit) / ticksPerUnit;
  const { min, max } = level.learningRateRange;
  switch (name) {
    case 'learningRate':
      return min * pow(max / min, position);
    case 'momentum':
      return position;
    case 'batchSize':
      return 1 << position;
  }
}

/** The nearest tick of a setting, for storing it in little space. */
export function toTick(name: ControlName, settings: RacerSettings, level: Level): number {
  return Math.round(toPosition(name, settings, level) * SCALES[name].ticksPerUnit);
}

/** The settings with one slider moved to a tick. */
export function moveToTick(
  settings: RacerSettings,
  name: ControlName,
  tick: number,
  level: Level,
): RacerSettings {
  return moveControl(settings, name, tick / SCALES[name].ticksPerUnit, level);
}

/** The settings after one key press. Presses land on whole key steps, or on the end. */
export function nudgeControl(
  settings: RacerSettings,
  name: ControlName,
  direction: 1 | -1,
  level: Level,
): RacerSettings {
  const { keyStep } = SCALES[name];
  const steps = toPosition(name, settings, level) / keyStep;
  // The small margin stops rounding from turning a press into no move at all.
  const next = direction === 1 ? Math.floor(steps + 1.001) : Math.ceil(steps - 1.001);
  return moveControl(settings, name, next * keyStep, level);
}

function countDoublings(value: number): number {
  return log(value) / log(2);
}
