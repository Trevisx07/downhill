import { create } from './dom';
import { text } from './text';
import './stats.css';

const REFRESH_SECONDS = 0.5;

export interface FrameStats {
  readonly backend: string;
  readonly quality: string;
  readonly drawCalls: number;
}

/** The ?stats readout. */
export class StatsReadout {
  // Every visible part of the page needs a landmark, or screen readers cannot jump to it.
  readonly #element = create('pre', {
    class: 'stats',
    attributes: { role: 'region', 'aria-label': text.stats },
  });
  #frames = 0;
  #seconds = 0;

  constructor() {
    document.body.append(this.#element);
  }

  addFrame(elapsedSeconds: number, { backend, quality, drawCalls }: FrameStats): void {
    this.#frames++;
    this.#seconds += elapsedSeconds;
    if (this.#seconds < REFRESH_SECONDS) return;
    this.#element.textContent = [
      `${(this.#frames / this.#seconds).toFixed(0)} fps`,
      `${((1000 * this.#seconds) / this.#frames).toFixed(1)} ms`,
      `${drawCalls} draw calls`,
      backend,
      `${quality} quality`,
    ].join('\n');
    this.#frames = 0;
    this.#seconds = 0;
  }
}
