import type { FlowState } from '../game/flow';
import type { GameAction } from '../game/game';
import type { RaceResult } from '../game/result';
import type { Racer } from '../game/standings';
import { findNextLevel } from '../game/levels';
import { create, createButton } from './dom';
import { createLineSample, createMarker } from './icons';
import { LossChart } from './loss-chart';
import { createMedalList } from './medals';
import { createShareBox } from './share-box';
import {
  type RacerNames,
  describeBest,
  describeFinish,
  describeNewBest,
  describeRacer,
  describeSharedRun,
  describeVerdict,
  nameRacers,
  text,
} from './text';
import type { Send, View, ViewContext } from './view';

type ResultState = Extract<FlowState, { screen: 'result' }>;
type Choice = readonly [name: string, action: GameAction];

export function createResult({ send, palette }: ViewContext, state: ResultState): View {
  const { level, plan, result } = state;
  const { isWatching } = plan;
  const names = nameRacers(isWatching);
  const { heading, sentence } = describeOutcome(state);
  const title = create('h1', { attributes: { tabindex: '-1' } }, heading);
  const chart = new LossChart(palette, describeChart(result, names));

  const element = create(
    'main',
    { class: 'result' },
    create(
      'div',
      { class: 'result-block', attributes: { 'data-cover': '' } },
      create(
        'div',
        { class: 'result-scroll' },
        create('p', { class: 'trail' }, createMarker(level.trail), level.title),
        title,
        create('p', { class: 'verdict' }, sentence),
        ...(isWatching ? [] : createMedals(state)),
        create('h2', {}, text.result.order),
        create('ol', { class: 'final-order' }, ...createRows(result, names)),
        create('h2', {}, text.result.chart),
        chart.element,
        isWatching ? null : create('p', { class: 'best' }, describeBestRun(result)),
        createShareBox(result.links),
      ),
      createActions(listChoices(state), send),
    ),
  );
  return {
    element,
    firstFocus: title,
    resize: () => {
      chart.resize();
      chart.draw(result);
    },
  };
}

function describeOutcome({ plan, result }: ResultState): { heading: string; sentence: string } {
  if (!plan.isWatching || !plan.shared) return describeVerdict(result.verdict);
  const { end } = plan.shared;
  return { heading: describeFinish(end, true), sentence: describeSharedRun(end) };
}

function describeBestRun({ best, isNewBest }: RaceResult): string {
  return best && isNewBest ? describeNewBest(best) : describeBest(best, text.result.noBest);
}

function createMedals({ plan, result }: ResultState): HTMLElement[] {
  const medals = [
    create('h2', { class: 'visually-hidden' }, text.result.medals),
    createMedalList(plan.course.medals, result.medals),
  ];
  if (result.medals.length > 0) return medals;
  return [...medals, create('p', { class: 'help' }, text.result.onlyFinishers)];
}

/** What to do next. The first choice gets the sign board. */
function listChoices({ level, plan, result }: ResultState): Choice[] {
  const levels: Choice = [text.result.levels, { type: 'allLevels' }];
  if (plan.isWatching) {
    return [
      [text.shared.race, { type: 'raceShared' }],
      [text.shared.watchAgain, { type: 'restart' }],
      levels,
    ];
  }
  const retry: Choice = [text.result.retry, { type: 'restart' }];
  const next: Choice[] = findNextLevel(level) ? [[text.result.next, { type: 'nextLevel' }]] : [];
  const isReady = result.medals.length > 0;
  const mountain: Choice[] = plan.course.mountain
    ? [[text.briefing.newMountain, { type: 'newMountain' }]]
    : [];
  return [...(isReady ? [...next, retry] : [retry, ...next]), ...mountain, levels];
}

function createActions(choices: readonly Choice[], send: Send): HTMLElement {
  return create(
    'div',
    { class: 'result-actions' },
    ...choices.map(([name, action], i) =>
      createButton(
        i === 0 ? 'sign-button' : 'plain-button',
        () => {
          send(action);
        },
        name,
      ),
    ),
  );
}

function createRows({ order }: RaceResult, names: RacerNames): HTMLLIElement[] {
  return order.map((racer, place) => createRow(racer, place, names));
}

function createRow(racer: Racer, place: number, names: RacerNames): HTMLLIElement {
  return create(
    'li',
    { attributes: { 'data-racer': racer.id } },
    create('span', { class: 'rank' }, String(place + 1)),
    create('span', { class: 'racer-name' }, names[racer.id]),
    createLineSample(racer.id),
    create('span', { class: 'racer-status' }, describeRacer(racer)),
  );
}

/** The chart in words, for anyone who cannot see it. */
function describeChart({ order }: RaceResult, names: RacerNames): string {
  const racers = order.map((racer) => `${names[racer.id]}: ${describeRacer(racer)}`);
  return `${text.result.chart}. ${racers.join('. ')}.`;
}
