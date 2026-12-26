import type { Mountain, Recipe } from '../core/landscape/mountain';
import { type Level, levels } from '../core/race/levels';
import {
  GHOST_MEDALS,
  type LevelGoal,
  MOUNTAIN_MEDALS,
  type MedalSet,
  settleMedals,
} from './medals';

/** Difficulty, shown with the marker that ski areas use for it. */
export type Trail = 'green' | 'blue' | 'black';

/** Where the ground of a level comes from. */
export type Ground =
  | { readonly kind: 'formula'; readonly race: Level }
  /** A network is trained first. `seed` makes the map of the first visit. */
  | { readonly kind: 'network'; readonly recipe: Recipe; readonly seed: number };

/** Everything the game and the interface need to know about a level. */
export interface GameLevel {
  /** Kept in saved games and links. Letters, digits and dashes only. */
  readonly id: string;
  readonly title: string;
  readonly trail: Trail;
  /** The setting this level teaches. */
  readonly lesson: string;
  /** The real name of the function or the dataset behind it. */
  readonly subject: string;
  readonly briefing: readonly [string, string];
  readonly medals: MedalSet<LevelGoal>;
  readonly ground: Ground;
}

/** A level that is ready to race. A new mountain makes a new course on the same level. */
export interface Course {
  readonly level: GameLevel;
  readonly race: Level;
  readonly mountain: Mountain | null;
  readonly medals: MedalSet;
}

export function createCourse(level: GameLevel, race: Level, mountain: Mountain | null): Course {
  return { level, race, mountain, medals: settleMedals(level.medals, mountain) };
}

function findFormula(id: string): Ground {
  const race = levels.find((candidate) => candidate.id === id);
  if (!race) throw new Error(`There is no race level called ${id}`);
  return { kind: 'formula', race };
}

/** In playing order. A new level is one more entry here. */
export const gameLevels: readonly GameLevel[] = [
  {
    id: 'himmelblau',
    title: 'Four Valleys',
    trail: 'green',
    lesson: 'Learning rate',
    subject: 'Himmelblau function',
    briefing: [
      'Low ground means low loss, which is good, and any of the four flags counts.',
      'Raise the learning rate to get there sooner, but not so far that you overshoot.',
    ],
    medals: GHOST_MEDALS,
    ground: findFormula('himmelblau'),
  },
  {
    id: 'rosenbrock',
    title: 'The Long Bend',
    trail: 'blue',
    lesson: 'Momentum',
    subject: 'Rosenbrock function',
    briefing: [
      'Finding the valley floor is easy, but following its long, flat bend is slow.',
      'Build up momentum to carry your speed around it.',
    ],
    medals: [
      { id: 'valley', goal: { kind: 'valley' } },
      { id: 'all', goal: { kind: 'beatAll' } },
      { id: 'par', goal: { kind: 'par', steps: 250 } },
    ],
    ground: findFormula('rosenbrock'),
  },
  {
    id: 'rastrigin',
    title: 'Egg Crate',
    trail: 'black',
    lesson: 'Batch size',
    subject: 'Rastrigin function',
    briefing: [
      'Every dip looks like the bottom, but only the one with the flag is.',
      'Use a small batch to shake loose, then a large one to settle at the flag.',
    ],
    medals: [
      { id: 'valley', goal: { kind: 'valley' } },
      { id: 'par', goal: { kind: 'par', steps: 680 } },
      { id: 'hard-par', goal: { kind: 'par', steps: 370 } },
    ],
    ground: findFormula('rastrigin'),
  },
  {
    id: 'spirals',
    title: 'Spirals',
    trail: 'blue',
    lesson: 'All three settings',
    subject: 'Real network, spirals dataset',
    briefing: [
      'This ground is the loss of a real network that learned to tell two spirals apart.',
      'Hurry down with a high learning rate, then raise the batch size to settle at the flag.',
    ],
    medals: MOUNTAIN_MEDALS,
    ground: {
      kind: 'network',
      recipe: { id: 'spirals', name: 'Spirals', dataset: 'spirals', noise: 0.03, width: 2.2 },
      seed: 1,
    },
  },
  {
    id: 'circles',
    title: 'Circles',
    trail: 'blue',
    lesson: 'Slowing down in time',
    subject: 'Real network, circles dataset',
    briefing: [
      'This network had to draw a ring, and its valley is long and curved.',
      'Take the open slopes fast, then lower the learning rate before the walls close in.',
    ],
    medals: MOUNTAIN_MEDALS,
    ground: {
      kind: 'network',
      recipe: { id: 'circles', name: 'Circles', dataset: 'circles', noise: 0.1, width: 3 },
      seed: 1,
    },
  },
  {
    id: 'moons',
    title: 'Two Moons',
    trail: 'black',
    lesson: 'Braking',
    subject: 'Real network, two moons dataset',
    briefing: [
      'Speed is the danger here, and the grip meter cannot see it.',
      'Go fast, then ease the momentum down before the flag, or the ball flies off.',
    ],
    medals: MOUNTAIN_MEDALS,
    ground: {
      kind: 'network',
      recipe: { id: 'moons', name: 'Two moons', dataset: 'moons', noise: 0.15, width: 3 },
      seed: 1,
    },
  },
];

export function findLevel(id: string): GameLevel | null {
  return gameLevels.find((level) => level.id === id) ?? null;
}

/** The level after this one, or null after the last. */
export function findNextLevel(level: GameLevel): GameLevel | null {
  return gameLevels[gameLevels.indexOf(level) + 1] ?? null;
}
