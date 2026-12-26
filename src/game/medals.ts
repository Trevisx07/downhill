import type { Mountain } from '../core/landscape/mountain';
import type { OptimizerName } from '../core/optimizers';
import type { Racer } from '../core/race/racer';
import { orderRacers } from './standings';

/** What a player who reached the valley also has to do. */
export type MedalGoal =
  | { readonly kind: 'valley' }
  | { readonly kind: 'beatGhost'; readonly ghost: OptimizerName }
  | { readonly kind: 'beatAll' }
  /** Get there in fewer steps than this. */
  | { readonly kind: 'par'; readonly steps: number };

/** Every mountain has a par of its own, so on a real level the steps are only known later. */
export type LevelGoal = MedalGoal | { readonly kind: 'mountainPar' };

interface Medal<Goal> {
  /** Kept in saved games, so it must never change its meaning on a level. */
  readonly id: string;
  readonly goal: Goal;
}

/** The three medals of a level, from easy to hard. */
export type MedalSet<Goal = MedalGoal> = readonly [Medal<Goal>, Medal<Goal>, Medal<Goal>];

/** For levels where beating the ghosts one by one is the challenge. */
export const GHOST_MEDALS: MedalSet = [
  { id: 'valley', goal: { kind: 'valley' } },
  { id: 'sgd', goal: { kind: 'beatGhost', ghost: 'sgd' } },
  { id: 'all', goal: { kind: 'beatAll' } },
];

/** For levels on a real network. */
export const MOUNTAIN_MEDALS: MedalSet<LevelGoal> = [
  { id: 'valley', goal: { kind: 'valley' } },
  { id: 'all', goal: { kind: 'beatAll' } },
  { id: 'par', goal: { kind: 'mountainPar' } },
];

/**
 * Par follows the pace of the simple plan. The plan moves the sliders at once in the test races,
 * and a person needs some steps for that. Fitted so that about half of its runs by key presses
 * beat par, on short and on long maps.
 */
const PAR_PER_PACE = 0.9;
const PAR_FOR_KEYS = 42;
const PAR_ROUNDING = 5;

export function findPar({ pace }: Pick<Mountain, 'pace'>): number {
  return PAR_ROUNDING * Math.round((PAR_PER_PACE * pace + PAR_FOR_KEYS) / PAR_ROUNDING);
}

/** The medals with the par of a mountain filled in. */
export function settleMedals(
  [first, second, third]: MedalSet<LevelGoal>,
  mountain: Mountain | null,
): MedalSet {
  const settle = ({ id, goal }: Medal<LevelGoal>): Medal<MedalGoal> => {
    if (goal.kind !== 'mountainPar') return { id, goal };
    if (!mountain) throw new Error('Only a mountain has a par of its own');
    return { id, goal: { kind: 'par', steps: findPar(mountain) } };
  };
  return [settle(first), settle(second), settle(third)];
}

/**
 * The ids of the medals this race wins. Only a player who reached the valley wins anything.
 * Otherwise ending the race during an early lead would count as beating the ghosts.
 */
export function awardMedals(medals: MedalSet, racers: readonly Racer[]): string[] {
  const order = orderRacers(racers.filter(({ id }) => id !== 'rival'));
  const place = order.findIndex(({ id }) => id === 'player');
  const player = order[place];
  if (player.status !== 'converged') return [];
  const isWon = (goal: MedalGoal): boolean => {
    switch (goal.kind) {
      case 'valley':
        return true;
      case 'beatGhost':
        return order.findIndex(({ id }) => id === goal.ghost) > place;
      case 'beatAll':
        return place === 0;
      case 'par':
        return player.steps < goal.steps;
    }
  };
  return medals.filter(({ goal }) => isWon(goal)).map(({ id }) => id);
}
