import { type Level, levels } from '../core/race/levels';
import {
  BATCH_SIZE_RANGE,
  MOMENTUM_RANGE,
  type RacerSettings,
  type Range,
} from '../core/race/settings';

export function getElement<T extends HTMLElement>(id: string, type: new () => T): T {
  const element = document.getElementById(id);
  if (!(element instanceof type)) throw new Error(`Missing element #${id}`);
  return element;
}

/** The form that sets up and tunes a race. The learning rate slider is logarithmic, because useful rates span decades. */
export class RaceControls {
  readonly #form = getElement('controls', HTMLFormElement);
  readonly #level = getElement('level', HTMLSelectElement);
  readonly #seed = getElement('seed', HTMLInputElement);
  readonly #learningRate = getElement('learning-rate', HTMLInputElement);
  readonly #momentum = getElement('momentum', HTMLInputElement);
  readonly #batchSize = getElement('batch-size', HTMLInputElement);

  constructor(onRestart: () => void, onSettingsChange: () => void) {
    this.#level.append(...levels.map(({ id, name }) => new Option(name, id)));
    setRange(this.#momentum, MOMENTUM_RANGE);
    setRange(this.#batchSize, BATCH_SIZE_RANGE);
    this.#showLevelDefaults();

    this.#level.addEventListener('change', () => {
      this.#showLevelDefaults();
      this.#form.requestSubmit();
    });
    this.#seed.addEventListener('change', () => {
      this.#form.requestSubmit();
    });
    for (const slider of [this.#learningRate, this.#momentum, this.#batchSize]) {
      slider.addEventListener('input', () => {
        this.#showValues();
        onSettingsChange();
      });
    }
    // The browser only fires submit when the seed is valid.
    this.#form.addEventListener('submit', (event) => {
      event.preventDefault();
      onRestart();
    });
  }

  get level(): Level {
    return levels[this.#level.selectedIndex];
  }

  get seed(): number {
    return this.#seed.valueAsNumber;
  }

  get settings(): RacerSettings {
    const { min, max } = this.level.learningRateRange;
    return {
      learningRate: min * (max / min) ** this.#learningRate.valueAsNumber,
      momentum: this.#momentum.valueAsNumber,
      batchSize: this.#batchSize.valueAsNumber,
    };
  }

  #showLevelDefaults(): void {
    const { learningRateRange, playerSettings } = this.level;
    const { min, max } = learningRateRange;
    const { learningRate, momentum, batchSize } = playerSettings;
    this.#learningRate.valueAsNumber = Math.log(learningRate / min) / Math.log(max / min);
    this.#momentum.valueAsNumber = momentum;
    this.#batchSize.valueAsNumber = batchSize;
    this.#showValues();
  }

  #showValues(): void {
    const { learningRate, momentum, batchSize } = this.settings;
    getElement('learning-rate-value', HTMLOutputElement).value = learningRate.toPrecision(2);
    getElement('momentum-value', HTMLOutputElement).value = momentum.toFixed(2);
    getElement('batch-size-value', HTMLOutputElement).value = String(batchSize);
  }
}

function setRange(slider: HTMLInputElement, { min, max }: Range): void {
  slider.min = String(min);
  slider.max = String(max);
}
