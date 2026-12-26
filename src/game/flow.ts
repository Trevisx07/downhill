import type { Racer } from '../core/race/racer';
import type { RecordedRun } from '../core/race/race';
import type { Course, GameLevel } from './levels';
import type { PackedRun } from './links';
import type { RaceResult } from './result';

/** A run from a link that was repeated and ended as promised. */
export interface SharedRun {
  readonly run: RecordedRun;
  readonly end: Racer;
}

/** What is raced and how. Starting again keeps all of it. */
export interface RacePlan {
  readonly course: Course;
  /** Fixed by a shared link. Without one, every race gets a new seed. */
  readonly seed: number | null;
  readonly shared: SharedRun | null;
  /** Shows the shared run in place of the player. */
  readonly isWatching: boolean;
}

/** What to open: a level, the seed of its map, and what a link added. */
export interface CourseRequest {
  readonly level: GameLevel;
  readonly mapSeed: number;
  readonly raceSeed: number | null;
  readonly run: PackedRun | null;
}

/**
 * Why a level or a link did not open:
 * - damagedLink: the link makes no sense
 * - otherVersion: the link comes from a version of the game with other numbers
 * - mismatch: the run of the link does not end the way the link says
 * - noFairMap: no map of this seed passed the checks
 * - buildFailed: the build crashed or went silent
 */
export type Problem = 'damagedLink' | 'otherVersion' | 'mismatch' | 'noFairMap' | 'buildFailed';

/** Where a race is between the opening camera sweep and the result. */
export type RacePhase =
  | { readonly name: 'sweep' }
  | { readonly name: 'countdown'; readonly count: 3 | 2 | 1 }
  | { readonly name: 'running' }
  /** The player has finished or escaped, and the race runs on for a moment. */
  | { readonly name: 'finishing' };

export interface RacingState {
  readonly screen: 'racing';
  readonly level: GameLevel;
  readonly plan: RacePlan;
  readonly phase: RacePhase;
}

export type FlowState =
  | { readonly screen: 'title'; readonly level: GameLevel }
  /** `level` is the one shown behind the list. */
  | { readonly screen: 'levels'; readonly level: GameLevel }
  /** A network is trained and its ground is measured. */
  | { readonly screen: 'building'; readonly level: GameLevel }
  /** `retry` is what the main button opens, if there is anything left to open. */
  | {
      readonly screen: 'problem';
      readonly level: GameLevel;
      readonly problem: Problem;
      readonly retry: CourseRequest | null;
    }
  /** Someone's run is ready to watch or to race. */
  | {
      readonly screen: 'shared';
      readonly level: GameLevel;
      readonly plan: RacePlan;
      readonly shared: SharedRun;
    }
  | { readonly screen: 'briefing'; readonly level: GameLevel; readonly plan: RacePlan }
  | RacingState
  /** Only a race can be paused, and it resumes exactly where it was. */
  | {
      readonly screen: 'paused';
      readonly level: GameLevel;
      readonly plan: RacePlan;
      readonly race: RacingState;
    }
  | {
      readonly screen: 'result';
      readonly level: GameLevel;
      readonly plan: RacePlan;
      readonly result: RaceResult;
    };

export type Screen = FlowState['screen'];

export type FlowAction =
  | { readonly type: 'play' }
  | { readonly type: 'preview'; readonly level: GameLevel }
  | { readonly type: 'start' }
  /** Starts the same plan again, from a race, a pause or a result. */
  | { readonly type: 'restart' }
  /** The two ways to use a shared run. */
  | { readonly type: 'watch' }
  | { readonly type: 'raceShared' }
  | { readonly type: 'skipIntro' }
  | { readonly type: 'cameraReady' }
  | { readonly type: 'countDown' }
  | { readonly type: 'playerDone' }
  | { readonly type: 'finish'; readonly result: RaceResult }
  | { readonly type: 'pause' }
  | { readonly type: 'resume' }
  | { readonly type: 'allLevels' }
  | { readonly type: 'back' }
  /** These three only come from the game itself, and they can interrupt any screen. */
  | { readonly type: 'build'; readonly level: GameLevel }
  | { readonly type: 'open'; readonly plan: RacePlan }
  | {
      readonly type: 'fail';
      readonly level: GameLevel;
      readonly problem: Problem;
      readonly retry: CourseRequest | null;
    };

const COUNTDOWN_START: RacePhase = { name: 'countdown', count: 3 };

/** Returns the next state. An action that means nothing here returns the same state. */
export function transition(state: FlowState, action: FlowAction): FlowState {
  switch (action.type) {
    case 'build':
      return { screen: 'building', level: action.level };
    case 'open':
      return open(action.plan);
    case 'fail': {
      const { level, problem, retry } = action;
      return { screen: 'problem', level, problem, retry };
    }
  }
  switch (state.screen) {
    case 'title':
      return action.type === 'play' ? listLevels(state.level) : state;
    case 'levels':
      return leaveLevels(state, action);
    case 'building':
    case 'problem':
      return isLeaving(action) ? listLevels(state.level) : state;
    case 'shared':
      if (isLeaving(action)) return listLevels(state.level);
      return leaveShared(state, state.plan, action, { name: 'sweep' });
    case 'briefing':
      if (action.type === 'start') return race(state.plan, { name: 'sweep' });
      return isLeaving(action) ? listLevels(state.level) : state;
    case 'racing':
      return leaveRace(state, action);
    case 'paused':
      return leavePause(state, action);
    case 'result':
      if (action.type === 'restart') return race(state.plan, COUNTDOWN_START);
      if (isLeaving(action)) return listLevels(state.level);
      return leaveShared(state, state.plan, action, COUNTDOWN_START);
  }
}

function isLeaving({ type }: FlowAction): boolean {
  return type === 'back' || type === 'allLevels';
}

function listLevels(level: GameLevel): FlowState {
  return { screen: 'levels', level };
}

function open(plan: RacePlan): FlowState {
  const { level } = plan.course;
  const { shared } = plan;
  return shared ? { screen: 'shared', level, plan, shared } : { screen: 'briefing', level, plan };
}

function race(plan: RacePlan, phase: RacePhase): RacingState {
  return { screen: 'racing', level: plan.course.level, plan, phase };
}

function leaveLevels(
  state: Extract<FlowState, { screen: 'levels' }>,
  action: FlowAction,
): FlowState {
  switch (action.type) {
    case 'preview':
      return action.level === state.level ? state : listLevels(action.level);
    case 'back':
      return { screen: 'title', level: state.level };
    default:
      return state;
  }
}

/** Switches between watching a shared run and racing it. */
function leaveShared(
  state: FlowState,
  plan: RacePlan,
  { type }: FlowAction,
  phase: RacePhase,
): FlowState {
  if (!plan.shared || (type !== 'watch' && type !== 'raceShared')) return state;
  return race({ ...plan, isWatching: type === 'watch' }, phase);
}

function leaveRace(state: RacingState, action: FlowAction): FlowState {
  const { level, plan, phase } = state;
  switch (action.type) {
    case 'pause':
      return { screen: 'paused', level, plan, race: state };
    case 'restart':
      return race(plan, COUNTDOWN_START);
    case 'back':
    case 'allLevels':
      return listLevels(level);
    case 'skipIntro':
      return phase.name === 'sweep' || phase.name === 'countdown'
        ? race(plan, { name: 'running' })
        : state;
    case 'cameraReady':
      return phase.name === 'sweep' ? race(plan, COUNTDOWN_START) : state;
    case 'countDown':
      return phase.name === 'countdown' ? race(plan, countDown(phase.count)) : state;
    case 'playerDone':
      return phase.name === 'running' ? race(plan, { name: 'finishing' }) : state;
    case 'finish':
      return { screen: 'result', level, plan, result: action.result };
    default:
      return state;
  }
}

function countDown(count: 3 | 2 | 1): RacePhase {
  if (count === 1) return { name: 'running' };
  return { name: 'countdown', count: count === 3 ? 2 : 1 };
}

function leavePause(
  state: Extract<FlowState, { screen: 'paused' }>,
  action: FlowAction,
): FlowState {
  switch (action.type) {
    case 'resume':
      return state.race;
    case 'restart':
    case 'back':
    case 'allLevels':
    case 'finish':
      return leaveRace(state.race, action);
    default:
      return state;
  }
}
