import {
  CONTROL_NAMES,
  type ControlName,
  type RacerSettings,
  getScale,
  toPosition,
} from '../game/controls';
import type { RacePlan } from '../game/flow';
import { create, setText } from './dom';
import { GripMeter } from './grip-meter';
import { CONTROL_KEYS } from './keyboard';
import { controlText, formatControl, text } from './text';
import type { Send } from './view';

interface Slider {
  readonly input: HTMLInputElement;
  /** The slider itself tells screen readers its value, so this one is only to look at. */
  readonly output: HTMLElement;
}

/** The three live settings and the grip meter. */
export class ControlPanel {
  readonly element: HTMLElement;
  readonly grip = new GripMeter();
  readonly #sliders: Readonly<Record<ControlName, Slider>>;
  readonly #plan: RacePlan;
  #shown: RacerSettings | null = null;

  constructor(send: Send, plan: RacePlan) {
    this.#plan = plan;
    this.#sliders = {
      learningRate: createSlider('learningRate', send),
      momentum: createSlider('momentum', send),
      batchSize: createSlider('batchSize', send),
    };
    this.element = create(
      'section',
      { class: 'controls', attributes: { 'aria-label': text.race.controls, 'data-cover': '' } },
      plan.isWatching ? create('p', { class: 'replay-note' }, text.race.replay) : null,
      ...CONTROL_NAMES.map((name) => layOutSlider(name, this.#sliders[name])),
      this.grip.element,
    );
    if (!plan.isWatching) return;
    for (const name of CONTROL_NAMES) this.#sliders[name].input.disabled = true;
  }

  get firstSlider(): HTMLInputElement {
    return this.#sliders.learningRate.input;
  }

  show(settings: RacerSettings): void {
    if (settings === this.#shown) return;
    this.#shown = settings;
    for (const name of CONTROL_NAMES) {
      const { input, output } = this.#sliders[name];
      const { min, max } = getScale(name);
      const position = toPosition(name, settings, this.#plan.course.race);
      const value = formatControl(name, settings[name]);
      input.valueAsNumber = position;
      input.style.setProperty('--share', String((position - min) / (max - min)));
      input.setAttribute('aria-valuetext', value);
      setText(output, value);
    }
  }
}

function createSlider(name: ControlName, send: Send): Slider {
  const { min, max, ticksPerUnit } = getScale(name);
  const input = create('input', {
    attributes: {
      type: 'range',
      id: name,
      min: String(min),
      max: String(max),
      step: String(1 / ticksPerUnit),
      'aria-describedby': `${name}-help`,
      'aria-keyshortcuts': CONTROL_KEYS[name].map(({ key }) => key.toUpperCase()).join(' '),
    },
  });
  input.addEventListener('input', () => {
    send({ type: 'move', control: name, position: input.valueAsNumber });
  });
  return {
    input,
    output: create('span', { class: 'control-value', attributes: { 'aria-hidden': 'true' } }),
  };
}

function layOutSlider(name: ControlName, { input, output }: Slider): HTMLElement {
  const [raise, lower] = CONTROL_KEYS[name];
  const showKey = (key: string) =>
    create('kbd', { attributes: { 'aria-hidden': 'true' } }, key.toUpperCase());
  return create(
    'div',
    { class: 'control' },
    create('label', { attributes: { for: name } }, controlText[name].name),
    output,
    create('div', { class: 'control-row' }, showKey(lower.key), input, showKey(raise.key)),
    create('p', { class: 'help', attributes: { id: `${name}-help` } }, controlText[name].help),
  );
}
