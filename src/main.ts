import type { Level } from './core/race/levels';
import { Game } from './game/game';
import type { FlowState } from './game/flow';
import type { Course } from './game/levels';
import type { SaveData, SaveStore } from './game/save-data';
import type { CameraMode } from './render/camera-rig';
import {
  type TerrainShape,
  createBareTerrain,
  createLevelTerrain,
  createNetworkTerrain,
} from './render/level-terrain';
import type { RaceScene } from './render/race-scene';
import type { BackendChoice } from './render/renderer';
import { Sounds } from './sound/sounds';
import { Stage } from './stage';
import { type Palette, readPalette } from './styles/palette';
import { Interface } from './ui/interface';
import { StatsReadout } from './ui/stats';
import { WorkerBuilder } from './worker/worker-builder';

const SEED_COUNT = 2 ** 32;

function readBackendChoice(query: URLSearchParams): BackendChoice {
  const choice = query.get('renderer');
  return choice === 'webgl' || choice === 'webgpu' ? choice : 'automatic';
}

function prefersReducedMotion(): boolean {
  return matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Loads the 3D code, which is most of the page, and starts it on the canvas. */
async function openScene(
  query: URLSearchParams,
  palette: Palette,
  onGraphicsLost: () => void,
): Promise<RaceScene> {
  const canvas = document.querySelector<HTMLCanvasElement>('#scene');
  if (!canvas) throw new Error('Missing element #scene');
  const [{ RaceScene }] = await Promise.all([
    import('./render/race-scene'),
    // The labels are drawn once, so their font has to be ready first. Another font will do too.
    document.fonts.load(`700 16px ${palette.headingFont}`).catch(() => undefined),
  ]);
  return RaceScene.create(canvas, {
    backend: readBackendChoice(query),
    palette,
    prefersReducedMotion: prefersReducedMotion(),
    onGraphicsLost,
  });
}

function findStore(): SaveStore | null {
  try {
    return localStorage;
  } catch {
    // Some privacy settings block even looking at it.
    return null;
  }
}

function pickCamera({ screen }: FlowState, { camera }: SaveData): CameraMode {
  switch (screen) {
    case 'racing':
    case 'paused':
      return camera === 'follow' ? 'chase' : 'overview';
    case 'result':
      return 'overview';
    default:
      return 'showcase';
  }
}

/** Keeps the shape of every ground, because measuring one again takes a moment. */
function createShapeStore(): (course: Course) => TerrainShape {
  const shapes = new WeakMap<Level, TerrainShape>();
  return ({ race, mountain }) => {
    const shape =
      shapes.get(race) ??
      (mountain
        ? createNetworkTerrain(mountain.ground, race.surface.domain)
        : createLevelTerrain(race));
    shapes.set(race, shape);
    return shape;
  };
}

/** The address keeps a shared link only while its race is open. */
function forgetLink(): void {
  if (location.hash) history.replaceState(null, '', location.pathname + location.search);
}

function isFromLink(state: FlowState): boolean {
  if (state.screen === 'building' || state.screen === 'problem') return true;
  return 'plan' in state && state.plan.seed !== null;
}

interface RunningGame {
  readonly showScene: (scene: RaceScene) => void;
  readonly showFailure: Interface['showFailure'];
}

/** Starts the game at once. Its scene can follow later. */
function runGame(palette: Palette, stats: StatsReadout | null): RunningGame {
  const stage = new Stage();
  const findShape = createShapeStore();
  const sounds = new Sounds();
  const isStill = prefersReducedMotion();
  let cameraMode: CameraMode | null = null;
  let previousTime: number | null = null;
  /** True while a mountain rises, so that its last details grow out of the ground so far. */
  let isRising = false;
  let shownView: Interface | null = null;
  let hasFailed = false;

  const game = new Game(
    {
      onStateChange: (state, previous) => {
        updateCamera();
        const isIntro = state.screen === 'racing' && state.phase.name === 'sweep';
        if (stage.isBusy && !isIntro && state.screen !== 'paused') stage.skipSweep();
        if (!isFromLink(state)) forgetLink();
        shownView?.showState(state, game.live);
        // Coming back from a pause is not a second finish.
        if (previous.screen !== 'paused' || state.screen === 'result') playStateSound(state);
      },
      onRaceLoaded: (race, course) => {
        updateCamera();
        sounds.startRace();
        const { state } = game;
        stage.load(race, () => findShape(course), {
          withSweep: state.screen === 'racing' && state.phase.name === 'sweep',
          isReplay: 'plan' in state && state.plan.isWatching,
          grows: isRising,
        });
        isRising = false;
      },
      onGroundFound: (ground) => {
        updateCamera();
        isRising = ground !== null && !isStill;
        // Ground that jumps from shape to shape would be motion too.
        if (ground === null || isRising) stage.showGround(createBareTerrain(ground), isRising);
      },
      onStep: (race) => {
        stage.showStep(race);
        sounds.followStep(race);
      },
      onSaveChange: (save) => {
        updateCamera();
        sounds.setOn(save.isSoundOn);
        shownView?.showSave(save);
      },
    },
    {
      store: findStore(),
      builder: new WorkerBuilder(
        () => new Worker(new URL('./worker/build-worker.ts', import.meta.url), { type: 'module' }),
      ),
      pickSeed: () => Math.floor(Math.random() * SEED_COUNT),
    },
  );

  function updateCamera(): void {
    const mode = pickCamera(game.state, game.save);
    if (mode === cameraMode) return;
    cameraMode = mode;
    stage.setCameraMode(mode);
  }

  function playStateSound(state: FlowState): void {
    if (state.screen === 'result') sounds.playMedals(state.result.medals.length);
    if (state.screen !== 'racing' || state.phase.name !== 'finishing') return;
    const status = game.live?.player.status;
    if (status === 'converged') sounds.playFinish();
    if (status === 'escaped') sounds.playEscape();
  }

  function updateSounds(): void {
    const { state, live } = game;
    const isRunning = state.screen === 'racing' && state.phase.name === 'running';
    sounds.update(isRunning, live?.grip.zone === 'slipping');
  }

  game.start();
  game.openLink(location.hash);
  const view = new Interface(
    {
      palette,
      send: (action) => {
        // The race cannot start before there is a map to see it on.
        if (action.type === 'skipIntro' && !stage.isReady) return;
        game.send(action);
      },
      onCoverChange: (cover) => {
        stage.setCoveredSpace(cover);
      },
    },
    game.state,
    game.live,
    game.save,
  );
  shownView = view;
  view.showLoading(true);
  sounds.setOn(game.save.isSoundOn);
  for (const type of ['pointerup', 'keydown']) {
    addEventListener(type, () => {
      sounds.wake();
    });
  }
  addEventListener('hashchange', () => {
    game.openLink(location.hash);
  });

  function runFrame(time: number): void {
    const elapsedSeconds = previousTime === null ? 0 : (time - previousTime) / 1000;
    previousTime = time;
    game.advance(elapsedSeconds, !stage.isBusy);
    stage.draw(game.progress, elapsedSeconds);
    const { live, buildStatus } = game;
    if (game.state.screen === 'racing' && live) view.showRace(live);
    if (buildStatus) view.showBuild(buildStatus);
    updateSounds();
    if (stage.stats) stats?.addFrame(elapsedSeconds, stage.stats);
  }

  function runWhileVisible(): void {
    if (hasFailed) return;
    if (document.hidden) {
      game.send({ type: 'pause' });
      updateSounds();
    }
    // Forgetting the last frame time means the time away does not count as elapsed.
    previousTime = null;
    stage.setFrameLoop(document.hidden ? null : runFrame);
  }

  document.addEventListener('visibilitychange', runWhileVisible);
  runWhileVisible();

  return {
    showScene: (scene) => {
      stage.attach(scene);
      view.showLoading(false);
      runWhileVisible();
    },
    showFailure: (failure) => {
      hasFailed = true;
      stage.setFrameLoop(null);
      sounds.setOn(false);
      view.showFailure(failure);
    },
  };
}

const query = new URLSearchParams(location.search);
const palette = readPalette();
const game = runGame(palette, query.has('stats') ? new StatsReadout() : null);
try {
  const scene = await openScene(query, palette, () => {
    game.showFailure('graphicsLost');
  });
  game.showScene(scene);
} catch (error) {
  console.error(error);
  game.showFailure('noGraphics');
}
