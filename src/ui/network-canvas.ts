import type { NetworkPicture } from '../game/network-picture';
import { type Palette, type Rgb, parseHex } from '../styles/palette';
import { create } from './dom';
import { text } from './text';

/** Drawing size in canvas pixels. CSS scales it to fit. */
const SIZE = 384;
const POINT_RADIUS = 7;
/** How strongly the two answers tint the ground behind the points. */
const TINT = 0.62;

/**
 * The dataset over the answer of the network at every place. The two kinds differ in colour
 * and in shape, and the ground is darkest where the network cannot decide.
 */
export class NetworkCanvas {
  readonly element = create('canvas', {
    class: 'network-canvas',
    attributes: { role: 'img', 'aria-label': text.network.picture },
  });
  readonly #context: CanvasRenderingContext2D;
  readonly #cells = document.createElement('canvas');
  readonly #cellContext: CanvasRenderingContext2D;
  readonly #palette: Palette;
  readonly #colours: { readonly none: Rgb; readonly kinds: readonly [Rgb, Rgb] };

  constructor(palette: Palette) {
    this.#palette = palette;
    this.#colours = {
      none: parseHex(palette.slate),
      kinds: [parseHex(palette.teal), parseHex(palette.gold)],
    };
    this.element.width = this.element.height = SIZE;
    this.#context = getContext(this.element);
    this.#cellContext = getContext(this.#cells);
  }

  draw(picture: NetworkPicture): void {
    this.#drawAnswers(picture);
    this.#drawPoints(picture);
  }

  #drawAnswers({ size, chances }: NetworkPicture): void {
    if (this.#cells.width !== size) this.#cells.width = this.#cells.height = size;
    const image = this.#cellContext.createImageData(size, size);
    const { none, kinds } = this.#colours;
    chances.forEach((chance, cell) => {
      const kind = kinds[chance > 0.5 ? 1 : 0];
      const share = TINT * Math.abs(2 * chance - 1);
      // The lowest row comes first in the picture, and last on a canvas.
      const row = size - 1 - Math.floor(cell / size);
      const pixel = 4 * (row * size + (cell % size));
      for (let channel = 0; channel < 3; channel++) {
        image.data[pixel + channel] = none[channel] + share * (kind[channel] - none[channel]);
      }
      image.data[pixel + 3] = 255;
    });
    this.#cellContext.putImageData(image, 0, 0);
    this.#context.drawImage(this.#cells, 0, 0, SIZE, SIZE);
  }

  #drawPoints({ dataset: { points, labels }, reach }: NetworkPicture): void {
    const context = this.#context;
    const { slate, teal, gold } = this.#palette;
    context.strokeStyle = slate;
    context.lineWidth = 2;
    labels.forEach((label, i) => {
      const x = (SIZE * (1 + points[2 * i] / reach)) / 2;
      const y = (SIZE * (1 - points[2 * i + 1] / reach)) / 2;
      context.beginPath();
      if (label === 1) traceDiamond(context, x, y);
      else context.arc(x, y, POINT_RADIUS, 0, 2 * Math.PI);
      context.fillStyle = label === 1 ? gold : teal;
      context.fill();
      context.stroke();
    });
  }
}

function traceDiamond(context: CanvasRenderingContext2D, x: number, y: number): void {
  const reach = POINT_RADIUS * 1.25;
  context.moveTo(x, y - reach);
  context.lineTo(x + reach, y);
  context.lineTo(x, y + reach);
  context.lineTo(x - reach, y);
  context.closePath();
}

function getContext(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const context = canvas.getContext('2d');
  if (!context) throw new Error('This browser cannot draw on a 2D canvas');
  return context;
}
