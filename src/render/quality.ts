const QUALITY_LEVELS = ['low', 'medium', 'high'] as const;
export type QualityLevel = (typeof QUALITY_LEVELS)[number];

export interface QualitySettings {
  /** Share of the screen's own resolution, after the cap. */
  readonly resolution: number;
  readonly highestPixelRatio: number;
  readonly snowflakes: number;
}

export const QUALITY_SETTINGS: Readonly<Record<QualityLevel, QualitySettings>> = {
  low: { resolution: 0.7, highestPixelRatio: 1, snowflakes: 60 },
  medium: { resolution: 0.85, highestPixelRatio: 1.5, snowflakes: 120 },
  high: { resolution: 1, highestPixelRatio: 2, snowflakes: 200 },
};

const SLOW_FRAME_MS = 21;
const SMOOTH_FRAME_MS = 17.5;
const SLOW_SECONDS_TO_DROP = 1.5;
const SMOOTH_SECONDS_TO_RISE = 6;
/** Each drop makes the next rise wait this much longer, so quality settles. */
const RISE_DELAY_GROWTH = 3;
/** Longer frames count as this long, so one pause cannot trigger a drop. */
const LONGEST_FRAME_MS = 250;
const AVERAGE_SHARE = 0.1;

/** Picks a quality level from frame times. It drops quickly and rises slowly. */
export class QualityGovernor {
  #index = QUALITY_LEVELS.length - 1;
  #averageMs = 1000 / 60;
  #slowSeconds = 0;
  #smoothSeconds = 0;
  #secondsToRise = SMOOTH_SECONDS_TO_RISE;

  get level(): QualityLevel {
    return QUALITY_LEVELS[this.#index];
  }

  /** Returns true when the level changed. */
  addFrame(measuredMs: number): boolean {
    const frameMs = Math.min(measuredMs, LONGEST_FRAME_MS);
    this.#averageMs += AVERAGE_SHARE * (frameMs - this.#averageMs);
    const seconds = frameMs / 1000;
    this.#slowSeconds = this.#averageMs > SLOW_FRAME_MS ? this.#slowSeconds + seconds : 0;
    this.#smoothSeconds = this.#averageMs < SMOOTH_FRAME_MS ? this.#smoothSeconds + seconds : 0;

    if (this.#slowSeconds >= SLOW_SECONDS_TO_DROP && this.#index > 0) {
      this.#secondsToRise *= RISE_DELAY_GROWTH;
      this.#moveBy(-1);
      return true;
    }
    if (this.#smoothSeconds >= this.#secondsToRise && this.#index < QUALITY_LEVELS.length - 1) {
      this.#moveBy(1);
      return true;
    }
    return false;
  }

  #moveBy(change: number): void {
    this.#index += change;
    this.#slowSeconds = 0;
    this.#smoothSeconds = 0;
  }
}
