import { type GripZone, HIGHEST_SHOWN_LOAD } from '../game/grip-gauge';
import { create, setText } from './dom';
import { createTracks } from './icons';
import { gripText, text } from './text';

/** Shows how much of the local grip is used, as a word, a shape and a pointer on a scale. */
export class GripMeter {
  readonly element: HTMLElement;
  readonly #word = create('span', { class: 'grip-word' });
  readonly #pointer = create('span', { class: 'grip-pointer' });
  readonly #scale: HTMLElement;
  #zone: GripZone | null = null;

  constructor() {
    this.#scale = create(
      'div',
      {
        class: 'grip-scale',
        attributes: {
          role: 'meter',
          'aria-label': text.grip.name,
          'aria-describedby': 'grip-help',
          'aria-valuemin': '0',
          'aria-valuemax': '100',
        },
      },
      create('span', { class: 'grip-zone', attributes: { 'data-zone': 'calm' } }),
      create('span', { class: 'grip-zone', attributes: { 'data-zone': 'near' } }),
      create('span', { class: 'grip-zone', attributes: { 'data-zone': 'slipping' } }),
      this.#pointer,
    );
    this.element = create(
      'div',
      { class: 'grip' },
      create('span', { class: 'grip-name', attributes: { 'aria-hidden': 'true' } }, text.grip.name),
      create(
        'span',
        { class: 'grip-state', attributes: { 'aria-hidden': 'true' } },
        createTracks('calm'),
        createTracks('near'),
        createTracks('slipping'),
        createTracks('offMap'),
        this.#word,
      ),
      this.#scale,
      create('p', { class: 'help', attributes: { id: 'grip-help' } }, text.grip.help),
    );
  }

  show(load: number, zone: GripZone): void {
    const share = Math.min(1, load / HIGHEST_SHOWN_LOAD);
    this.#pointer.style.transform = `translateX(${(100 * share).toFixed(1)}%)`;
    if (zone === this.#zone) return;
    this.#zone = zone;
    this.element.dataset.zone = zone;
    setText(this.#word, gripText[zone]);
    this.#scale.setAttribute('aria-valuenow', String(Math.round(100 * share)));
    this.#scale.setAttribute('aria-valuetext', gripText[zone]);
  }
}
