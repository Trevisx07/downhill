import type { OptimizerSettings } from '../optimizers';

export interface Range {
  readonly min: number;
  readonly max: number;
}

export interface RacerSettings extends OptimizerSettings {
  readonly batchSize: number;
}

export const MOMENTUM_RANGE: Range = { min: 0, max: 0.99 };
export const BATCH_SIZE_RANGE: Range = { min: 1, max: 256 };

/** Pulls settings into the allowed ranges. Throws on NaN, which no range can fix. */
export function limitSettings(settings: RacerSettings, learningRateRange: Range): RacerSettings {
  return {
    learningRate: limit('learningRate', settings.learningRate, learningRateRange),
    momentum: limit('momentum', settings.momentum, MOMENTUM_RANGE),
    batchSize: limit('batchSize', settings.batchSize, BATCH_SIZE_RANGE),
  };
}

function limit(name: string, value: number, { min, max }: Range): number {
  if (Number.isNaN(value)) throw new RangeError(`${name} must be a number`);
  return Math.min(max, Math.max(min, value));
}
