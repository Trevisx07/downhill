import type { LossHistory } from '../game/loss-history';
import type { RacerId } from '../game/standings';
import type { Palette } from '../styles/palette';
import { create } from './dom';
import { LINE_DASHES } from './icons';
import { formatLoss, text } from './text';

/** In the same order as the histories. The player is drawn last, on top. */
const RACERS: readonly RacerId[] = ['player', 'sgd', 'momentum', 'adam', 'rival'];
const PADDING = 8;
const LABEL_SIZE = 13;
/** The chart reaches this far below the target loss, and stops there. */
const FLOOR_SHARE = 0.15;
const CEILING_SHARE = 1.6;

export interface ChartData {
  readonly history: LossHistory;
  readonly stepLimit: number;
  readonly targetLoss: number;
}

/** The loss of all racers on a log scale. The line at the target marks the valley. */
export class LossChart {
  readonly element = create('canvas', { class: 'chart', attributes: { role: 'img' } });
  readonly #palette: Palette;
  #width = 0;
  #height = 0;

  constructor(palette: Palette, label: string) {
    this.#palette = palette;
    this.element.setAttribute('aria-label', label);
  }

  /** Matches the drawing to the size on the page. Call when that may have changed. */
  resize(): void {
    this.#width = this.element.clientWidth;
    this.#height = this.element.clientHeight;
    this.element.width = Math.round(this.#width * devicePixelRatio);
    this.element.height = Math.round(this.#height * devicePixelRatio);
  }

  draw({ history, stepLimit, targetLoss }: ChartData): void {
    const context = this.element.getContext('2d');
    if (!context || this.#width === 0) return;
    context.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
    context.clearRect(0, 0, this.#width, this.#height);

    const top = Math.log(history.of(0)[0] * CEILING_SHARE);
    const bottom = Math.log(targetLoss * FLOOR_SHARE);
    const toX = (step: number) => PADDING + (step / stepLimit) * (this.#width - 2 * PADDING);
    const toY = (loss: number) => {
      const share = (top - Math.log(Math.max(loss, 1e-12))) / (top - bottom);
      return PADDING + Math.min(1, Math.max(0, share)) * (this.#height - 2 * PADDING);
    };

    this.#drawTarget(context, toY(targetLoss), targetLoss);
    context.lineJoin = 'round';
    context.lineCap = 'round';
    for (let racer = history.racerCount - 1; racer >= 0; racer--) {
      const id = RACERS[racer];
      const isPlayer = id === 'player';
      tracePath(context, history.of(racer), toX, toY);
      context.setLineDash([...LINE_DASHES[id]]);
      context.lineWidth = isPlayer ? 3 : 2;
      context.strokeStyle = isPlayer ? this.#palette.gold : this.#palette.snow;
      context.stroke();
    }
    context.setLineDash([]);
  }

  #drawTarget(context: CanvasRenderingContext2D, y: number, targetLoss: number): void {
    context.beginPath();
    context.moveTo(PADDING, y);
    context.lineTo(this.#width - PADDING, y);
    context.lineWidth = 1.5;
    context.strokeStyle = this.#palette.teal;
    context.stroke();
    context.fillStyle = this.#palette.teal;
    context.font = `600 ${LABEL_SIZE}px ${this.#palette.headingFont}`;
    context.textAlign = 'right';
    context.textBaseline = 'bottom';
    const label = `${text.race.valley} ${formatLoss(targetLoss).replace(/0+$/, '')}`;
    context.fillText(label, this.#width - PADDING, y - 2);
  }
}

/** One point per pixel at most, so a long race costs no more to draw than a short one. */
function tracePath(
  context: CanvasRenderingContext2D,
  losses: Float64Array,
  toX: (step: number) => number,
  toY: (loss: number) => number,
): void {
  const stride = Math.max(1, Math.ceil(1 / (toX(1) - toX(0))));
  context.beginPath();
  for (let step = 0; step < losses.length; step += stride) {
    context.lineTo(toX(step), toY(losses[step]));
  }
  context.lineTo(toX(losses.length - 1), toY(losses[losses.length - 1]));
}
