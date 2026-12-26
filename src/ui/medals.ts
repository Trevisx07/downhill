import type { LevelGoal, MedalSet } from '../game/medals';
import { create, createHidden } from './dom';
import { type IconName, createIcon } from './icons';
import { describeGoal, text } from './text';

const GOAL_ICONS: Readonly<Record<LevelGoal['kind'], IconName>> = {
  valley: 'valley',
  beatGhost: 'medal',
  beatAll: 'trophy',
  par: 'timer',
  mountainPar: 'timer',
};

/** All three medals with their goals. The ones not won yet are only outlined. */
export function createMedalList(medals: MedalSet, won: readonly string[]): HTMLUListElement {
  return create(
    'ul',
    { class: 'medals' },
    ...medals.map(({ id, goal }, place) => {
      const isWon = won.includes(id);
      return create(
        'li',
        { attributes: { 'data-place': String(place + 1), 'data-won': String(isWon) } },
        create('span', { class: 'medal-disc' }, createIcon(GOAL_ICONS[goal.kind])),
        describeGoal(goal),
        createHidden(`, ${isWon ? text.result.won : text.result.notWon}`),
      );
    }),
  );
}

/** Just the discs, for tight places. */
export function createMedalRow(medals: MedalSet<LevelGoal>, won: readonly string[]): HTMLElement {
  return create(
    'span',
    { class: 'medal-row' },
    ...medals.map(({ id, goal }, place) =>
      create(
        'span',
        {
          class: 'medal-disc',
          attributes: { 'data-place': String(place + 1), 'data-won': String(won.includes(id)) },
        },
        createIcon(GOAL_ICONS[goal.kind]),
      ),
    ),
    createHidden(`${won.length} of ${medals.length} medals`),
  );
}
