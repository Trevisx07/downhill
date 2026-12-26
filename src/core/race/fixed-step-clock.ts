export const STEPS_PER_SECOND = 60;

/** A longer pause than this, such as a hidden tab, is dropped instead of replayed in a burst. */
const LONGEST_FRAME_SECONDS = 0.25;

/** Turns uneven frame times into a whole number of race steps. */
export class FixedStepClock {
  #owedSteps = 0;

  /** How far time has moved from the last step towards the next, from 0 to 1. */
  get progress(): number {
    return this.#owedSteps;
  }

  /** Returns how many steps to run for this frame. */
  tick(elapsedSeconds: number): number {
    this.#owedSteps += Math.min(elapsedSeconds, LONGEST_FRAME_SECONDS) * STEPS_PER_SECOND;
    const wholeSteps = Math.floor(this.#owedSteps);
    this.#owedSteps -= wholeSteps;
    return wholeSteps;
  }
}
