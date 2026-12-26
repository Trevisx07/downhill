import type { Racer, RacerId } from '../core/race/racer';
import type { Domain, Point } from '../core/surfaces/surface';
import type { Palette } from '../styles/palette';

/** Drawing size in canvas pixels. CSS scales it to fit the page. */
const SIZE = 1200;
const BALL_RADIUS = 17;
const TRAIL_WIDTH = 5;
const TRAIL_OUTLINE_WIDTH = 9;

export const RACER_LABELS: Record<RacerId, { name: string; letter: string }> = {
  player: { name: 'Player', letter: 'P' },
  sgd: { name: 'SGD', letter: 'S' },
  momentum: { name: 'Momentum', letter: 'M' },
  adam: { name: 'Adam', letter: 'A' },
  rival: { name: 'Shared run', letter: 'R' },
};

/** One path per racer, in the same order as the racers. */
export type Trails = readonly (readonly Point[])[];

export class RaceView {
  readonly #context: CanvasRenderingContext2D;
  readonly #palette: Palette;

  constructor(canvas: HTMLCanvasElement, palette: Palette) {
    canvas.width = SIZE;
    canvas.height = SIZE;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('This browser cannot draw on a 2D canvas');
    this.#context = context;
    this.#palette = palette;
  }

  draw(
    heatmap: HTMLCanvasElement,
    domain: Domain,
    minima: readonly Point[],
    racers: readonly Racer[],
    trails: Trails,
  ): void {
    const place = ({ x, y }: Point): Point => ({
      x: ((x - domain.xMin) / (domain.xMax - domain.xMin)) * SIZE,
      y: ((domain.yMax - y) / (domain.yMax - domain.yMin)) * SIZE,
    });

    this.#context.drawImage(heatmap, 0, 0, SIZE, SIZE);
    for (const minimum of minima) this.#drawMinimum(place(minimum));

    // Drawn last to first, so the player ends up on top.
    for (let i = racers.length - 1; i >= 0; i--) this.#drawTrail(racers[i], trails[i].map(place));
    for (const racer of racers.toReversed()) this.#drawBall(racer, place(racer.position));
  }

  #drawMinimum({ x, y }: Point): void {
    this.#context.beginPath();
    this.#context.arc(x, y, BALL_RADIUS * 1.6, 0, 2 * Math.PI);
    this.#stroke(this.#palette.slate, 3);
  }

  #drawTrail(racer: Racer, path: readonly Point[]): void {
    this.#context.lineJoin = 'round';
    this.#context.beginPath();
    for (const { x, y } of path) this.#context.lineTo(x, y);
    this.#stroke(this.#palette.slate, TRAIL_OUTLINE_WIDTH);
    this.#stroke(this.#colourOf(racer), TRAIL_WIDTH);
  }

  #drawBall(racer: Racer, { x, y }: Point): void {
    const context = this.#context;
    context.beginPath();
    context.arc(x, y, BALL_RADIUS, 0, 2 * Math.PI);
    context.fillStyle = this.#colourOf(racer);
    context.fill();
    this.#stroke(this.#palette.slate, 4);

    context.fillStyle = this.#palette.slate;
    context.font = `22px ${this.#palette.numberFont}`;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(RACER_LABELS[racer.id].letter, x, y + 1);
  }

  #colourOf({ id }: Racer): string {
    return id === 'player' ? this.#palette.gold : this.#palette.snow;
  }

  #stroke(colour: string, width: number): void {
    this.#context.strokeStyle = colour;
    this.#context.lineWidth = width;
    this.#context.stroke();
  }
}
