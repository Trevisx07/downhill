import type { FlowState } from '../game/flow';
import { create, createButton } from './dom';
import { createMarker } from './icons';
import { createBack } from './menu-screens';
import { describeSharedRun, problemText, text, trailText } from './text';
import type { View, ViewContext } from './view';

type StateOf<S extends FlowState['screen']> = Extract<FlowState, { screen: S }>;

/** Someone shared a run. It can be watched, or raced as one more ghost. */
export function createShared({ send }: ViewContext, { level, shared }: StateOf<'shared'>): View {
  const race = createButton(
    'sign-button',
    () => {
      send({ type: 'raceShared' });
    },
    text.shared.race,
  );
  const watch = createButton(
    'plain-button',
    () => {
      send({ type: 'watch' });
    },
    text.shared.watch,
  );
  const element = create(
    'main',
    { class: 'briefing' },
    create(
      'div',
      { class: 'briefing-block', attributes: { 'data-cover': '' } },
      createBack(text.briefing.back, send),
      create('p', { class: 'trail' }, createMarker(level.trail), trailText[level.trail]),
      create('h1', {}, level.title),
      create('p', { class: 'function-name' }, level.subject),
      create('p', { class: 'shared-result' }, describeSharedRun(shared.end)),
      create('p', { class: 'briefing-text' }, text.shared.explain),
      create('p', { class: 'help' }, level.briefing.join(' ')),
      create('div', { class: 'briefing-actions' }, race, watch),
    ),
  );
  return { element, firstFocus: race };
}

/** Something did not open. Says why, and offers what still works. */
export function createProblem({ send }: ViewContext, state: StateOf<'problem'>): View {
  const { heading, sentence, retry } = problemText[state.problem];
  const title = create('h1', { attributes: { tabindex: '-1' } }, heading);
  const levels = createButton(
    state.retry ? 'plain-button' : 'sign-button',
    () => {
      send({ type: 'allLevels' });
    },
    text.result.levels,
  );
  const element = create(
    'main',
    { class: 'briefing' },
    create(
      'div',
      { class: 'briefing-block', attributes: { 'data-cover': '' } },
      title,
      create('p', { class: 'briefing-text' }, sentence),
      create(
        'div',
        { class: 'briefing-actions' },
        state.retry
          ? createButton(
              'sign-button',
              () => {
                send({ type: 'retry' });
              },
              retry,
            )
          : null,
        levels,
      ),
    ),
  );
  return { element, firstFocus: title };
}
