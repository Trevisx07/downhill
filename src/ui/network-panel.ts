import type { NetworkPicture } from '../game/network-picture';
import type { Palette } from '../styles/palette';
import { create, setText } from './dom';
import { createIcon } from './icons';
import { NetworkCanvas } from './network-canvas';
import { formatShare, text } from './text';

const REFRESH_MS = 100;
/** Phones and low windows have no room to spare, so there the panel starts closed. */
const LITTLE_ROOM = '(orientation: portrait), (max-height: 50rem)';

/** The dataset as the network sees it with the weights at the ball. */
export class NetworkPanel {
  readonly element: HTMLDetailsElement;
  readonly #canvas: NetworkCanvas;
  readonly #accuracy = create('span', { class: 'accuracy' });
  readonly #paint: () => NetworkPicture;
  #drawnAt = -Infinity;

  constructor(palette: Palette, paint: () => NetworkPicture) {
    this.#paint = paint;
    this.#canvas = new NetworkCanvas(palette);
    this.element = create(
      'details',
      { class: 'network', attributes: { 'data-cover': '' } },
      create('summary', {}, createIcon('network'), text.network.heading, createIcon('open')),
      create(
        'div',
        { class: 'network-body' },
        this.#canvas.element,
        create('p', {}, this.#accuracy, ` ${text.network.accuracy}`),
        create(
          'details',
          { class: 'network-note' },
          create('summary', {}, text.network.question),
          create('p', { class: 'help' }, text.network.answer),
        ),
      ),
    );
    this.element.open = !matchMedia(LITTLE_ROOM).matches;
    this.element.addEventListener('toggle', () => {
      this.refresh();
    });
  }

  /** Call as often as you like. It only draws when it is open and its picture is old. */
  show(time: number): void {
    if (!this.element.open || time - this.#drawnAt < REFRESH_MS) return;
    this.#drawnAt = time;
    const picture = this.#paint();
    this.#canvas.draw(picture);
    setText(this.#accuracy, formatShare(picture.accuracy));
  }

  /** Draws on the next call, however new the picture is. */
  refresh(): void {
    this.#drawnAt = -Infinity;
  }
}
