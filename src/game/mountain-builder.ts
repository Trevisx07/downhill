import type { BuildEvent, Mountain, Recipe } from '../core/landscape/mountain';

/** `noFairMap` means that this seed has no good map. `buildFailed` can work on another try. */
export type BuildFailure = 'noFairMap' | 'buildFailed';

export interface BuildListener {
  readonly onEvent: (event: BuildEvent) => void;
  readonly onDone: (mountain: Mountain) => void;
  readonly onFail: (failure: BuildFailure) => void;
}

/** Builds mountains somewhere else, so that the page stays smooth. */
export interface MountainBuilder {
  /** Starts a build and returns a function that cancels it. A cancelled build stays silent. */
  build(recipe: Recipe, seed: number, listener: BuildListener): () => void;
}
