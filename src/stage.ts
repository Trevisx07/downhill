import type { Race } from './core/race/race';
import type { CameraMode } from './render/camera-rig';
import type { TerrainShape } from './render/level-terrain';
import type { CoveredSpace, LoadOptions, RaceScene, SceneStats } from './render/race-scene';

type OnFrame = (time: number) => void;

/**
 * Stands in for the 3D scene, whose code takes the longest to arrive. Until then it remembers
 * the last thing to show, so the title and the menus never have to wait.
 */
export class Stage {
  #scene: RaceScene | null = null;
  #showLast: ((scene: RaceScene) => void) | null = null;
  #cameraMode: CameraMode | null = null;
  #covered: CoveredSpace | null = null;
  #onFrame: OnFrame | null = null;
  #request = 0;

  get isReady(): boolean {
    return this.#scene !== null;
  }

  /** True while a race should wait for the opening sweep, or for the scene itself. */
  get isBusy(): boolean {
    return this.#scene?.isSweeping ?? true;
  }

  get stats(): SceneStats | null {
    return this.#scene?.stats ?? null;
  }

  attach(scene: RaceScene): void {
    this.setFrameLoop(null);
    this.#scene = scene;
    if (this.#cameraMode) scene.setCameraMode(this.#cameraMode);
    if (this.#covered) scene.setCoveredSpace(this.#covered);
    this.#showLast?.(scene);
    this.#showLast = null;
  }

  /** `findShape` can take a moment, so it only runs once there is a scene to show it. */
  load(race: Race, findShape: () => TerrainShape, options: LoadOptions): void {
    this.#show((scene) => {
      scene.load(race, findShape(), options);
    });
  }

  showGround(shape: TerrainShape, grows: boolean): void {
    this.#show((scene) => {
      scene.showGround(shape, grows);
    });
  }

  showStep(race: Race): void {
    this.#scene?.showStep(race);
  }

  skipSweep(): void {
    this.#scene?.skipSweep();
  }

  draw(progress: number, elapsedSeconds: number): void {
    this.#scene?.draw(progress, elapsedSeconds);
  }

  setCameraMode(mode: CameraMode): void {
    this.#cameraMode = mode;
    this.#scene?.setCameraMode(mode);
  }

  setCoveredSpace(covered: CoveredSpace): void {
    this.#covered = covered;
    this.#scene?.setCoveredSpace(covered);
  }

  /** Starts or stops calling back once per screen frame. */
  setFrameLoop(onFrame: OnFrame | null): void {
    cancelAnimationFrame(this.#request);
    this.#onFrame = onFrame;
    if (this.#scene) this.#scene.setFrameLoop(onFrame);
    else if (onFrame) this.#request = requestAnimationFrame(this.#runFrame);
  }

  readonly #runFrame = (time: number): void => {
    this.#request = requestAnimationFrame(this.#runFrame);
    this.#onFrame?.(time);
  };

  #show(show: (scene: RaceScene) => void): void {
    if (this.#scene) show(this.#scene);
    else this.#showLast = show;
  }
}
