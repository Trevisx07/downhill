import { describe, expect, it } from 'vitest';
import {
  type FlowAction,
  type FlowState,
  type RacePlan,
  type RacingState,
  transition,
} from '../../src/game/flow';
import { createCourse, gameLevels } from '../../src/game/levels';
import type { RaceResult } from '../../src/game/result';
import { createTestRacer, getFormula } from './helpers';

const [green, blue] = gameLevels;
// The state machine only passes the result along, so its content does not matter here.
const result = {} as RaceResult;

const plan: RacePlan = {
  course: createCourse(green, getFormula(green.id), null),
  seed: null,
  shared: null,
  isWatching: false,
};
const shared = { run: { inputs: [], steps: 9 }, end: createTestRacer('player', {}) };
const sharedPlan: RacePlan = { ...plan, seed: 5, shared };

const racing: RacingState = { screen: 'racing', level: green, plan, phase: { name: 'running' } };
const states: Record<string, FlowState> = {
  title: { screen: 'title', level: green },
  levels: { screen: 'levels', level: green },
  building: { screen: 'building', level: green },
  problem: { screen: 'problem', level: green, problem: 'damagedLink', retry: null },
  shared: { screen: 'shared', level: green, plan: sharedPlan, shared },
  briefing: { screen: 'briefing', level: green, plan },
  racing,
  paused: { screen: 'paused', level: green, plan, race: racing },
  result: { screen: 'result', level: green, plan, result },
  sharedResult: { screen: 'result', level: green, plan: sharedPlan, result },
};

const actions: readonly FlowAction[] = [
  { type: 'play' },
  { type: 'preview', level: blue },
  { type: 'start' },
  { type: 'restart' },
  { type: 'watch' },
  { type: 'raceShared' },
  { type: 'skipIntro' },
  { type: 'cameraReady' },
  { type: 'countDown' },
  { type: 'playerDone' },
  { type: 'finish', result },
  { type: 'pause' },
  { type: 'resume' },
  { type: 'allLevels' },
  { type: 'back' },
];
/** What a link or a finished build can do at any moment. */
const interruptions: readonly FlowAction[] = [
  { type: 'build', level: blue },
  { type: 'open', plan },
  { type: 'open', plan: sharedPlan },
  { type: 'fail', level: green, problem: 'buildFailed', retry: null },
];

function run(start: FlowState, ...types: FlowAction['type'][]): FlowState {
  return types.reduce((state, type) => {
    const action = actions.find((candidate) => candidate.type === type);
    if (!action) throw new Error(type);
    return transition(state, action);
  }, start);
}

describe('flow', () => {
  it('goes from the title to a result', () => {
    expect(run(states.title, 'play', 'preview')).toEqual({ screen: 'levels', level: blue });
    let state = run(states.briefing, 'start');
    expect(state).toMatchObject({ screen: 'racing', phase: { name: 'sweep' } });
    const counts = [];
    for (state = run(state, 'cameraReady'); ; state = run(state, 'countDown')) {
      if (state.screen !== 'racing' || state.phase.name !== 'countdown') break;
      counts.push(state.phase.count);
    }
    expect(counts).toEqual([3, 2, 1]);
    expect(state).toEqual(racing);
    expect(run(state, 'playerDone', 'finish')).toEqual(states.result);
  });

  it('allows only these moves, and ignores every other action', () => {
    const moves = Object.entries(states).map(([name, state]) => [
      name,
      actions
        .filter((action) => transition(state, action) !== state)
        .map((action) => `${action.type} > ${transition(state, action).screen}`),
    ]);
    const leave = ['allLevels > levels', 'back > levels'];
    expect(Object.fromEntries(moves)).toEqual({
      title: ['play > levels'],
      levels: ['preview > levels', 'back > title'],
      building: leave,
      problem: leave,
      shared: ['watch > racing', 'raceShared > racing', ...leave],
      briefing: ['start > racing', ...leave],
      racing: [
        'restart > racing',
        'playerDone > racing',
        'finish > result',
        'pause > paused',
        ...leave,
      ],
      paused: ['restart > racing', 'finish > result', 'resume > racing', ...leave],
      result: ['restart > racing', ...leave],
      sharedResult: ['restart > racing', 'watch > racing', 'raceShared > racing', ...leave],
    });
  });

  it('opens links and finished builds from anywhere', () => {
    for (const state of Object.values(states)) {
      expect(interruptions.map((action) => transition(state, action).screen)).toEqual([
        'building',
        'briefing',
        'shared',
        'problem',
      ]);
    }
  });

  it('remembers whether a shared run is watched or raced', () => {
    const watching = run(states.shared, 'watch');
    expect(watching).toMatchObject({ plan: { isWatching: true, seed: 5 } });
    const again = run(watching, 'restart');
    expect(again).toMatchObject({ plan: { isWatching: true } });
    expect(run(again, 'finish', 'raceShared')).toMatchObject({ plan: { isWatching: false } });
  });

  it('skips the sweep and the countdown straight into the race', () => {
    for (const phase of [{ name: 'sweep' }, { name: 'countdown', count: 3 }] as const) {
      expect(run({ ...racing, phase }, 'skipIntro')).toEqual(racing);
    }
  });

  it('resumes the phase it paused', () => {
    const counting: RacingState = { ...racing, phase: { name: 'countdown', count: 2 } };
    expect(run(counting, 'pause', 'resume')).toBe(counting);
  });

  it('does not compile impossible states', () => {
    // @ts-expect-error A pause needs the race it interrupts.
    const pausedNothing: FlowState = { screen: 'paused', level: green, plan };
    // @ts-expect-error The title has no result.
    const titleWithResult: FlowState = { screen: 'title', level: green, result };
    // @ts-expect-error The countdown starts at 3.
    const longCountdown: RacingState = { ...racing, phase: { name: 'countdown', count: 4 } };
    expect([pausedNothing, titleWithResult, longCountdown]).toHaveLength(3);
  });
});
