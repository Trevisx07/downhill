import type { OptimizerName } from '../optimizers';
import { himmelblau } from '../surfaces/himmelblau';
import { rastrigin } from '../surfaces/rastrigin';
import { rosenbrock } from '../surfaces/rosenbrock';
import type { Surface } from '../surfaces/surface';
import type { Randomness } from './randomness';
import type { RacerSettings, Range } from './settings';

export interface Level {
  readonly id: string;
  readonly name: string;
  readonly surface: Surface;
  readonly learningRateRange: Range;
  readonly playerSettings: RacerSettings;
  readonly ghostSettings: Readonly<Record<OptimizerName, RacerSettings>>;
  readonly randomness: Randomness;
  /** A racer that holds a loss at or below this has converged. */
  readonly targetLoss: number;
  readonly stepLimit: number;
  /** See createDisplayHeight. */
  readonly heightSoftness: number;
}

export const levels: readonly Level[] = [
  {
    id: 'rosenbrock',
    name: 'Rosenbrock',
    surface: rosenbrock,
    learningRateRange: { min: 0.00001, max: 0.01 },
    playerSettings: { learningRate: 0.0003, momentum: 0.8, batchSize: 32 },
    ghostSettings: {
      sgd: { learningRate: 0.001, momentum: 0, batchSize: 32 },
      momentum: { learningRate: 0.0003, momentum: 0.9, batchSize: 32 },
      adam: { learningRate: 0.02, momentum: 0.9, batchSize: 32 },
    },
    randomness: { kind: 'noise', spread: 10 },
    targetLoss: 0.01,
    stepLimit: 2400,
    heightSoftness: 1,
  },
  {
    id: 'himmelblau',
    name: 'Himmelblau',
    surface: himmelblau,
    learningRateRange: { min: 0.000005, max: 0.05 },
    playerSettings: { learningRate: 0.00003, momentum: 0.8, batchSize: 32 },
    ghostSettings: {
      sgd: { learningRate: 0.00015, momentum: 0, batchSize: 32 },
      momentum: { learningRate: 0.00002, momentum: 0.9, batchSize: 32 },
      adam: { learningRate: 0.01, momentum: 0.9, batchSize: 32 },
    },
    randomness: { kind: 'noise', spread: 10 },
    targetLoss: 0.05,
    stepLimit: 1200,
    heightSoftness: 50,
  },
  {
    id: 'rastrigin',
    name: 'Rastrigin',
    surface: rastrigin,
    learningRateRange: { min: 0.0001, max: 0.1 },
    playerSettings: { learningRate: 0.001, momentum: 0.8, batchSize: 32 },
    ghostSettings: {
      sgd: { learningRate: 0.001, momentum: 0, batchSize: 32 },
      momentum: { learningRate: 0.001, momentum: 0.9, batchSize: 32 },
      adam: { learningRate: 0.05, momentum: 0.9, batchSize: 32 },
    },
    randomness: { kind: 'noise', spread: 60 },
    targetLoss: 0.5,
    stepLimit: 1800,
    heightSoftness: 40,
  },
];
