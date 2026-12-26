import { exp } from '../core/maths';
import { type Curvature, estimateCurvature, gripLoad, largestEigenvalue } from '../core/race/grip';
import type { Racer } from '../core/race/racer';
import type { Level } from '../core/race/levels';

export type GripZone = 'calm' | 'near' | 'slipping' | 'offMap';

export interface GripReading {
  readonly curvature: Curvature;
  readonly load: number;
}

/** The highest load the meter shows. */
export const HIGHEST_SHOWN_LOAD = 1.6;

const NEAR_LOAD = 0.7;
const SLIPPING_LOAD = 1;
/** A zone is left only once the load falls this far below its start, so it cannot flicker. */
const ZONE_MARGIN = 0.1;
/** A rising load shows sooner than a falling one, because a slip can be over in a moment. */
const RISING_SECONDS = 0.05;
const FALLING_SECONDS = 0.18;
/** Long enough to read the word. A ball that was thrown can be on ground without any load. */
const SLIPPING_HOLD_SECONDS = 0.8;

export function readGrip({ position, settings }: Racer, { surface }: Level): GripReading {
  const curvature = estimateCurvature(surface, position);
  const load = gripLoad(settings.learningRate, settings.momentum, largestEigenvalue(curvature));
  return { curvature, load };
}

/** Steadies the grip load for display. */
export class GripGauge {
  #load = 0;
  #zone: GripZone = 'calm';
  #heldSeconds = 0;

  get load(): number {
    return this.#load;
  }

  get zone(): GripZone {
    return this.#zone;
  }

  update(load: number, elapsedSeconds: number): void {
    if (this.#zone === 'offMap') return;
    const wanted = Math.min(load, HIGHEST_SHOWN_LOAD);
    const seconds = wanted > this.#load ? RISING_SECONDS : FALLING_SECONDS;
    this.#load += (1 - exp(-elapsedSeconds / seconds)) * (wanted - this.#load);
    this.#heldSeconds = Math.max(0, this.#heldSeconds - elapsedSeconds);

    const slippingFrom = SLIPPING_LOAD - (this.#zone === 'slipping' ? ZONE_MARGIN : 0);
    const nearFrom = NEAR_LOAD - (this.#zone === 'calm' ? 0 : ZONE_MARGIN);
    if (this.#load >= slippingFrom) {
      this.#zone = 'slipping';
      this.#heldSeconds = SLIPPING_HOLD_SECONDS;
    } else if (this.#heldSeconds === 0) {
      this.#zone = this.#load >= nearFrom ? 'near' : 'calm';
    }
  }

  /** The ball has left the map. This stays until the next race. */
  leaveMap(): void {
    this.#zone = 'offMap';
    this.#load = HIGHEST_SHOWN_LOAD;
  }
}
