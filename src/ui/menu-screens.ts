import type { RacePlan } from '../game/flow';
import { type GameLevel, gameLevels } from '../game/levels';
import type { SaveData } from '../game/save-data';
import { create, createButton, createHidden } from './dom';
import { createIcon, createMarker } from './icons';
import { createMedalList, createMedalRow } from './medals';
import { SoundSwitch } from './sound-switch';
import { describeBest, text, trailText } from './text';
import type { Send, View, ViewContext } from './view';

export function createTitle({ send, save }: ViewContext): View {
  const play = createButton(
    'sign-button',
    () => {
      send({ type: 'play' });
    },
    text.title.play,
  );
  const sound = new SoundSwitch(send, save);
  const element = create(
    'main',
    { class: 'title' },
    create(
      'div',
      { class: 'title-block', attributes: { 'data-cover': '' } },
      create('h1', {}, text.title.name),
      create('p', {}, text.title.pitch),
      create('div', { class: 'title-actions' }, play, sound.element),
    ),
  );
  return {
    element,
    firstFocus: play,
    showSave: (changed) => {
      sound.show(changed);
    },
  };
}

/** The levels as boards on one sign post. Pointing at a board shows its terrain behind. */
export function createLevels({ send, save }: ViewContext, current: GameLevel): View {
  const boards = gameLevels.map((level) => createBoard(level, save, send));
  const element = create(
    'main',
    { class: 'levels' },
    create(
      'div',
      { class: 'levels-block', attributes: { 'data-cover': '' } },
      createBack(text.levels.back, send),
      create('h1', {}, text.levels.heading),
      create('ul', { class: 'post' }, ...boards.map((board) => create('li', {}, board))),
    ),
  );
  return {
    element,
    firstFocus: boards[gameLevels.indexOf(current)],
    showState: ({ level }) => {
      boards.forEach((board, i) => {
        board.dataset.shown = String(gameLevels[i] === level);
      });
    },
  };
}

function createBoard(level: GameLevel, save: SaveData, send: Send): HTMLButtonElement {
  const best = save.best[level.id];
  const board = createButton(
    'board',
    () => {
      send({ type: 'choose', level });
    },
    createMarker(level.trail),
    createHidden(`${trailText[level.trail]}. `),
    create(
      'span',
      { class: 'board-text' },
      create('span', { class: 'board-title' }, level.title),
      create('span', { class: 'board-line' }, level.lesson),
      create('span', { class: 'board-line board-subject' }, level.subject),
    ),
    create(
      'span',
      { class: 'board-best' },
      createMedalRow(level.medals, best?.medals ?? []),
      create('span', { class: 'board-score' }, describeBest(best, text.levels.notPlayed)),
    ),
  );
  // Moves rather than enters, so a resting mouse does not change the map on its own.
  for (const type of ['pointermove', 'focus']) {
    board.addEventListener(type, () => {
      send({ type: 'preview', level });
    });
  }
  return board;
}

export function createBriefing({ send, save }: ViewContext, plan: RacePlan): View {
  const { level, mountain, medals } = plan.course;
  const start = createButton(
    'sign-button',
    () => {
      send({ type: 'start' });
    },
    text.briefing.start,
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
      create('p', { class: 'briefing-text' }, level.briefing.join(' ')),
      create('h2', {}, text.briefing.medals),
      createMedalList(medals, save.best[level.id]?.medals ?? []),
      plan.seed === null ? null : create('p', { class: 'help' }, text.briefing.sameLuck),
      create(
        'div',
        { class: 'briefing-actions' },
        start,
        mountain
          ? createButton(
              'plain-button',
              () => {
                send({ type: 'newMountain' });
              },
              text.briefing.newMountain,
            )
          : null,
      ),
    ),
  );
  return { element, firstFocus: start };
}

export function createBack(label: string, send: Send): HTMLButtonElement {
  return createButton(
    'back',
    () => {
      send({ type: 'back' });
    },
    createIcon('back'),
    label,
  );
}
