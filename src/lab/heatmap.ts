import { createDisplayHeight } from '../core/display-height';
import type { Level } from '../core/race/levels';
import { type Palette, type Rgb, parseHex } from '../styles/palette';

const RESOLUTION = 256;

/** Draws a level seen from above: teal for low ground, gold for the middle, magma for peaks. */
export function drawHeatmap(
  { surface, heightSoftness }: Level,
  palette: Palette,
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = RESOLUTION;
  canvas.height = RESOLUTION;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('This browser cannot draw on a 2D canvas');

  const stops = [palette.teal, palette.gold, palette.magma].map(parseHex);
  const heightOf = createDisplayHeight(surface, heightSoftness);
  const { xMin, xMax, yMin, yMax } = surface.domain;
  const image = context.createImageData(RESOLUTION, RESOLUTION);

  for (let row = 0; row < RESOLUTION; row++) {
    const y = yMax - ((yMax - yMin) * (row + 0.5)) / RESOLUTION;
    for (let column = 0; column < RESOLUTION; column++) {
      const x = xMin + ((xMax - xMin) * (column + 0.5)) / RESOLUTION;
      const colour = blend(stops, heightOf(surface.value(x, y)));
      image.data.set([...colour, 255], 4 * (row * RESOLUTION + column));
    }
  }
  context.putImageData(image, 0, 0);
  return canvas;
}

/** Picks a colour from evenly spaced stops, for a height from 0 to 1. */
function blend(stops: readonly Rgb[], height: number): Rgb {
  const place = Math.min(1, height) * (stops.length - 1);
  const index = Math.min(Math.floor(place), stops.length - 2);
  const share = place - index;
  const mix = (channel: 0 | 1 | 2) =>
    stops[index][channel] * (1 - share) + stops[index + 1][channel] * share;
  return [mix(0), mix(1), mix(2)];
}
