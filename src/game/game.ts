import type { Ground, Mountain } from '../core/landscape/mountain';
import { createMountainLevel } from '../core/landscape/mountain';
import { LossPlane } from '../core/landscape/plane';
import { type Race, hashResult, repeatRun } from '../core/race/race';
import type { Racer } from '../core/race/racer';
import type { RacerSettings } from '../core/race/settings';
import { type BuildStatus, BuildWatcher } from './build-status';
import { type ControlName, moveControl, nudgeControl } from './controls';
import {
  type CourseRequest,
  type FlowAction,
  type FlowState,
  type Problem,
  type RacePlan,
  transition,
} from './flow';
import type { GripZone } from './grip-gauge';
import {
  type Course,
  type GameLevel,
  createCourse,
  findLevel,
  findNextLevel,
  gameLevels,
} from './levels';
import { type Challenge, encodeChallenge, encodeRun, readLink, unpackRun } from './links';
import type { LossHistory } from './loss-history';
import { awardMedals } from './medals';
import type { MountainBuilder } from './mountain-builder';
import { type NetworkPicture, createNetworkPainter } from './network-picture';
import type { Trouble } from './progress-monitor';
import { type RaceResult, describeRun } from './result';
import {
  type SaveData,
  type SaveStore,
  joinBest,
  loadSave,
  updateBest,
  writeSave,
} from './save-data';
import { Session } from './session';
import { orderRacers } from './standings';

const COUNT_SECONDS = 0.7;
/** Long enough to see the ball settle, or fall off the edge. */
const FINISHING_SECONDS = 1.7;
/** The ghosts run the rest of their race within this many frames. */
const FINISHING_FRAMES = 90;

export type GameAction =
  | FlowAction
  | { readonly type: 'choose'; readonly level: GameLevel }
  | { readonly type: 'nextLevel' }
  /** Opens the current level on a map that nobody has seen yet. */
  | { readonly type: 'newMountain' }
  /** Opens what a problem screen still has to offer. */
  | { readonly type: 'retry' }
  | { readonly type: 'move'; readonly control: ControlName; readonly position: number }
  | { readonly type: 'nudge'; readonly control: ControlName; readonly direction: 1 | -1 }
  | { readonly type: 'switchCamera' }
  | { readonly type: 'switchSound' }
  | { readonly type: 'endRace' };

/** What the interface shows while racing. Read it fresh every frame. */
export interface LiveRace {
  readonly step: number;
  readonly stepLimit: number;
  readonly targetLoss: number;
  readonly player: Racer;
  /** Best first. */
  readonly order: readonly Racer[];
  readonly settings: RacerSettings;
  readonly grip: { readonly load: number; readonly zone: GripZone };
  readonly hint: Trouble | null;
  readonly history: LossHistory;
  /** Shows the network with the weights at the ball. Only real levels have one. */
  readonly paintNetwork: (() => NetworkPicture) | null;
}

export interface GameEvents {
  /** The screen or the race phase changed. */
  readonly onStateChange: (state: FlowState, previous: FlowState) => void;
  /** A fresh race is waiting at its start, or being shown behind a menu. */
  readonly onRaceLoaded: (race: Race, course: Course) => void;
  /** Ground without a race on it. Null means that nothing is known about it yet. */
  readonly onGroundFound: (ground: Ground | null) => void;
  readonly onStep: (race: Race) => void;
  readonly onSaveChange: (save: SaveData) => void;
}

export interface GameTools {
  readonly store: SaveStore | null;
  readonly builder: MountainBuilder;
  readonly pickSeed: () => number;
}

interface Build {
  readonly watcher: BuildWatcher;
  readonly cancel: () => void;
}

/** Runs the rules. It knows nothing about how the game is drawn. */
export class Game {
  readonly #events: GameEvents;
  readonly #tools: GameTools;
  /** The last course on each level, so that coming back to it needs no waiting. */
  readonly #courses = new Map<string, Course>();
  #save: SaveData;
  #state: FlowState;
  #session: Session | null = null;
  #settings: RacerSettings | null = null;
  #paintNetwork: (() => NetworkPicture) | null = null;
  #build: Build | null = null;
  #phaseSeconds = 0;

  constructor(events: GameEvents, tools: GameTools) {
    this.#events = events;
    this.#tools = tools;
    this.#save = loadSave(tools.store);
    // A level that has to be built first would leave the title without a view.
    const last = findLevel(this.#save.lastLevel ?? '');
    const level = last?.ground.kind === 'formula' ? last : gameLevels[0];
    this.#state = { screen: 'title', level };
  }

  get state(): FlowState {
    return this.#state;
  }

  get save(): SaveData {
    return this.#save;
  }

  get buildStatus(): BuildStatus | null {
    return this.#build?.watcher.status ?? null;
  }

  /** How far time has moved towards the next step, from 0 to 1. */
  get progress(): number {
    return this.#session?.progress ?? 0;
  }

  get live(): LiveRace | null {
    if (!this.#session) return null;
    const { race, gauge, monitor, history } = this.#session;
    return {
      step: race.step,
      stepLimit: race.level.stepLimit,
      targetLoss: race.level.targetLoss,
      player: race.player,
      order: orderRacers(race.racers),
      settings: this.#settings ?? race.player.settings,
      grip: { load: gauge.load, zone: gauge.zone },
      hint: race.isPlayerDone || this.#isWatching ? null : monitor.trouble,
      history,
      paintNetwork: this.#paintNetwork,
    };
  }

  /** Shows the first ground. Call this once the listeners are ready. */
  start(): void {
    this.#showGround(this.#state.level);
  }

  /** Opens the part of an address after the page. Returns false if it is not one of our links. */
  openLink(hash: string): boolean {
    const link = readLink(hash);
    if (!link) return false;
    switch (link.kind) {
      case 'damaged':
        this.#fail(this.#state.level, 'damagedLink', null);
        break;
      case 'otherVersion': {
        const { challenge } = link;
        const retry = challenge && toRequest(challenge);
        this.#fail(challenge?.level ?? this.#state.level, 'otherVersion', retry);
        break;
      }
      case 'challenge':
        this.#request(toRequest(link.challenge));
        break;
      case 'run':
        this.#request({ ...toRequest(link.challenge), run: link.run });
        break;
    }
    return true;
  }

  send(action: GameAction): void {
    const { state } = this;
    switch (action.type) {
      case 'choose':
        if (state.screen === 'levels') this.#visit(action.level);
        return;
      case 'nextLevel': {
        const next = findNextLevel(state.level);
        if (state.screen === 'result' && next) this.#visit(next);
        return;
      }
      case 'newMountain':
        this.#findNewMountain();
        return;
      case 'retry':
        if (state.screen === 'problem' && state.retry) this.#request(state.retry);
        return;
      case 'move':
        this.#setControls((settings, level) =>
          moveControl(settings, action.control, action.position, level),
        );
        return;
      case 'nudge':
        this.#setControls((settings, level) =>
          nudgeControl(settings, action.control, action.direction, level),
        );
        return;
      case 'switchCamera':
        this.#changeSave({ camera: this.#save.camera === 'follow' ? 'map' : 'follow' });
        return;
      case 'switchSound':
        this.#changeSave({ isSoundOn: !this.#save.isSoundOn });
        return;
      case 'endRace':
        this.#endRace();
        return;
      default:
        this.#go(action);
    }
  }

  /** Moves time forward. A race waits while the opening sweep runs or the map is still missing. */
  advance(elapsedSeconds: number, isCameraReady: boolean): void {
    const session = this.#session;
    if (this.#state.screen !== 'racing' || !session || !isCameraReady) return;
    this.#phaseSeconds += elapsedSeconds;
    switch (this.#state.phase.name) {
      case 'sweep':
        this.#go({ type: 'cameraReady' });
        break;
      case 'countdown':
        session.wait(elapsedSeconds);
        if (this.#phaseSeconds >= COUNT_SECONDS) this.#go({ type: 'countDown' });
        break;
      case 'running':
        session.run(elapsedSeconds);
        if (session.race.isPlayerDone) this.#go({ type: 'playerDone' });
        break;
      case 'finishing': {
        // The ghosts of a player who is done get their full race before the order is final.
        const needsGhosts = session.race.player.status !== 'running';
        if (needsGhosts) session.runFast(FINISHING_FRAMES);
        const isSettled = !needsGhosts || session.race.isFinished;
        if (isSettled && this.#phaseSeconds >= FINISHING_SECONDS) this.#finish(session);
        break;
      }
    }
  }

  get #plan(): RacePlan | null {
    return 'plan' in this.#state ? this.#state.plan : null;
  }

  get #isWatching(): boolean {
    return this.#plan?.isWatching ?? false;
  }

  #go(action: FlowAction): void {
    const previous = this.#state;
    const next = transition(previous, action);
    if (next === previous) return;
    this.#state = next;
    if (next.screen !== 'paused' && previous.screen !== 'paused') this.#phaseSeconds = 0;
    if (next.screen !== 'building') this.#dropBuild();

    switch (action.type) {
      case 'open':
      case 'start':
      case 'restart':
      case 'watch':
      case 'raceShared':
        if (this.#plan) this.#loadPlan(this.#plan);
        break;
      default:
        // A menu shows the ground without a half finished race on it.
        if (next.level !== previous.level || isMenu(next) !== isMenu(previous)) {
          this.#showGround(next.level);
        }
    }
    if (action.type === 'start' || action.type === 'raceShared') {
      this.#changeSave({ lastLevel: next.level.id });
    }
    this.#events.onStateChange(next, previous);
  }

  /** Opens a level the way it was left, or on its first map. */
  #visit(level: GameLevel): void {
    const mapSeed = this.#courses.get(level.id)?.mountain?.seed ?? firstMapSeed(level);
    this.#request({ level, mapSeed, raceSeed: null, run: null });
  }

  #findNewMountain(): void {
    const { screen, level } = this.#state;
    const canLeave = screen === 'briefing' || screen === 'result';
    if (!canLeave || level.ground.kind !== 'network') return;
    this.#request({ level, mapSeed: this.#tools.pickSeed(), raceSeed: null, run: null });
  }

  #request(request: CourseRequest): void {
    const { level, mapSeed } = request;
    const { ground } = level;
    const known = this.#courses.get(level.id);
    if (known && (!known.mountain || known.mountain.seed === mapSeed)) {
      this.#open(known, request);
    } else if (ground.kind === 'formula') {
      this.#open(createCourse(level, ground.race, null), request);
    } else {
      this.#dropBuild();
      this.#go({ type: 'build', level });
      this.#showGround(null);
      const watcher = new BuildWatcher();
      const cancel = this.#tools.builder.build(ground.recipe, mapSeed, {
        onEvent: (event) => {
          watcher.observe(event);
          if (event.kind === 'ground') this.#events.onGroundFound(event.ground);
        },
        onDone: (mountain) => {
          this.#build = null;
          this.#open(createCourse(level, createMountainLevel(mountain), mountain), request);
        },
        onFail: (failure) => {
          this.#build = null;
          const retry = failure === 'noFairMap' ? this.#pickOtherMap(level) : request;
          this.#fail(level, failure, retry);
        },
      });
      this.#build = { watcher, cancel };
    }
  }

  #pickOtherMap(level: GameLevel): CourseRequest {
    return { level, mapSeed: this.#tools.pickSeed(), raceSeed: null, run: null };
  }

  /** Opens a finished course, after proving that a shared run ends the way its link says. */
  #open(course: Course, request: CourseRequest): void {
    const { level, raceSeed, run: packed } = request;
    this.#courses.set(level.id, course);
    const plan: RacePlan = { course, seed: raceSeed, shared: null, isWatching: false };
    if (!packed || raceSeed === null) {
      this.#go({ type: 'open', plan });
      return;
    }
    const run = unpackRun(packed, course.race);
    const end = repeatRun(course.race, raceSeed, run);
    if (hashResult(end) !== packed.result) {
      this.#fail(level, 'mismatch', { ...request, run: null });
      return;
    }
    this.#go({ type: 'open', plan: { ...plan, shared: { run, end } } });
  }

  #fail(level: GameLevel, problem: Problem, retry: CourseRequest | null): void {
    this.#go({ type: 'fail', level, problem, retry });
  }

  #dropBuild(): void {
    this.#build?.cancel();
    this.#build = null;
  }

  /** Shows a level behind a menu, or bare ground while nothing is known about it. */
  #showGround(level: GameLevel | null): void {
    const course = level && (this.#courses.get(level.id) ?? findFormulaCourse(level));
    if (course) {
      this.#loadPlan({ course, seed: null, shared: null, isWatching: false });
      return;
    }
    this.#session = null;
    this.#events.onGroundFound(null);
  }

  #loadPlan({ course, seed, shared, isWatching }: RacePlan): void {
    const options = shared && (isWatching ? { replay: shared.run } : { rival: shared.run });
    const { onStep, onRaceLoaded } = this.#events;
    const session = new Session(course, seed ?? this.#tools.pickSeed(), options ?? {}, onStep);
    if (this.#session?.course !== course) this.#paintNetwork = null;
    this.#session = session;
    this.#settings = isWatching ? null : course.race.playerSettings;
    this.#paintNetwork ??= course.mountain && this.#createPainter(course.mountain);
    this.#phaseSeconds = 0;
    onRaceLoaded(session.race, course);
  }

  #createPainter({ slice }: Mountain): () => NetworkPicture {
    const paint = createNetworkPainter(slice.dataset);
    const plane = new LossPlane(slice);
    return () => {
      const { x, y } = this.#session?.race.player.position ?? { x: 0, y: 0 };
      return paint(plane.parametersAt(x, y));
    };
  }

  #setControls(change: (settings: RacerSettings, level: Course['race']) => RacerSettings): void {
    const session = this.#session;
    if (this.#state.screen !== 'racing' || !session || !this.#settings) return;
    if (session.race.isPlayerDone) return;
    this.#settings = change(this.#settings, session.race.level);
    session.setSettings(this.#settings);
  }

  #endRace(): void {
    const { state } = this;
    const race = state.screen === 'paused' ? state.race : state;
    if (race.screen !== 'racing' || !this.#session) return;
    if (race.phase.name === 'running' || race.phase.name === 'finishing') {
      // A run without a single step could not be shared.
      const session = this.#session;
      session.runUntil(() => session.race.step > 0);
      this.#finish(session);
    }
  }

  /** A player who ends early is compared with the ghosts as they stand. */
  #finish(session: Session): void {
    const { race, monitor, history, course } = session;
    if (this.#isWatching) session.runUntil(() => race.isPlayerDone);
    if (race.player.status !== 'running') session.runUntil(() => race.isFinished);
    const { level, mountain } = course;
    const medals = this.#isWatching ? [] : awardMedals(course.medals, race.racers);
    const challenge = { level, mapSeed: mountain?.seed ?? 0, raceSeed: race.seed };
    const result: RaceResult = {
      order: orderRacers(race.racers),
      medals,
      verdict: describeRun(
        race.racers,
        monitor.trouble,
        session.highestRecentLoad,
        race.step >= race.level.stepLimit,
      ),
      history,
      stepLimit: race.level.stepLimit,
      targetLoss: race.level.targetLoss,
      ...(this.#isWatching ? { best: null, isNewBest: false } : this.#keepBest(race, medals)),
      links: {
        challenge: encodeChallenge(challenge),
        run: encodeRun(challenge, race.level, race.run, hashResult(race.player)),
      },
    };
    this.#go({ type: 'finish', result });
  }

  #keepBest({ player }: Race, medals: readonly string[]): ReturnType<typeof updateBest> {
    const { id } = this.#state.level;
    this.#readOtherTabs();
    const update = updateBest(this.#save.best[id], player, medals);
    this.#changeSave({ best: { ...this.#save.best, [id]: update.best } });
    return update;
  }

  #readOtherTabs(): void {
    const { best } = loadSave(this.#tools.store);
    this.#save = { ...this.#save, best: joinBest(this.#save.best, best) };
  }

  #changeSave(changes: Partial<SaveData>): void {
    this.#readOtherTabs();
    this.#save = { ...this.#save, ...changes };
    writeSave(this.#tools.store, this.#save);
    this.#events.onSaveChange(this.#save);
  }
}

/** On these screens the ground is only a view. */
function isMenu({ screen }: FlowState): boolean {
  return screen === 'title' || screen === 'levels' || screen === 'problem';
}

function toRequest({ level, mapSeed, raceSeed }: Challenge): CourseRequest {
  return { level, mapSeed, raceSeed, run: null };
}

function firstMapSeed({ ground }: GameLevel): number {
  return ground.kind === 'network' ? ground.seed : 0;
}

function findFormulaCourse(level: GameLevel): Course | null {
  const { ground } = level;
  return ground.kind === 'formula' ? createCourse(level, ground.race, null) : null;
}
