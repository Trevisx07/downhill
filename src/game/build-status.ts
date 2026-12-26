import type { BuildEvent } from '../core/landscape/mountain';
import { type TrainingFrame, createNetworkPainter } from './network-picture';

export type BuildStage = 'training' | 'survey' | 'test' | 'detail';

/** How far the build of a mountain is. */
export interface BuildStatus {
  readonly stage: BuildStage;
  /** Maps that were turned down so far. */
  readonly retries: number;
  /** Rough share of the whole work, from 0 to 1. It never goes back. */
  readonly share: number;
  /** Every report of the training so far, for playing it at a speed that people can follow. */
  readonly frames: readonly TrainingFrame[];
}

/** Where each stage begins and ends on the progress bar, from timed builds. */
const STAGE_SHARES: Readonly<Record<BuildStage, readonly [from: number, to: number]>> = {
  training: [0, 0.12],
  survey: [0.12, 0.17],
  test: [0.17, 0.6],
  detail: [0.6, 1],
};
const USUAL_TRAINING_STEPS = 600;
const USUAL_TESTS = 100;
/** The part of the finest pass in all the work after the test races. */
const FINEST_SHARE = 0.8;

const FIRST_STATUS: BuildStatus = { stage: 'training', retries: 0, share: 0, frames: [] };

/** Follows the events of a build. */
export class BuildWatcher {
  #status = FIRST_STATUS;
  #paint: ReturnType<typeof createNetworkPainter> | null = null;
  #tests = 0;

  get status(): BuildStatus {
    return this.#status;
  }

  observe(event: BuildEvent): void {
    switch (event.kind) {
      case 'attempt':
        this.#paint = createNetworkPainter(event.dataset);
        this.#tests = 0;
        this.#status = { ...this.#status, retries: event.retries, frames: [] };
        break;
      case 'training': {
        const { step, loss, parameters } = event;
        const paintWith = this.#paint;
        if (!paintWith) break;
        const frame = { step, loss, paint: () => paintWith(parameters) };
        this.#status = { ...this.#status, frames: [...this.#status.frames, frame] };
        this.#move('training', step / USUAL_TRAINING_STEPS);
        break;
      }
      case 'survey':
        if (event.stride > 2) this.#move('survey', event.share);
        else if (event.stride === 2) this.#move('detail', (1 - FINEST_SHARE) * event.share);
        else this.#move('detail', 1 - FINEST_SHARE + FINEST_SHARE * event.share);
        break;
      case 'test':
        this.#tests++;
        this.#move('test', this.#tests / USUAL_TESTS);
        break;
      case 'ground':
        break;
    }
  }

  #move(stage: BuildStage, shareOfStage: number): void {
    const [from, to] = STAGE_SHARES[stage];
    const share = from + (to - from) * Math.min(1, shareOfStage);
    this.#status = { ...this.#status, stage, share: Math.max(share, this.#status.share) };
  }
}
