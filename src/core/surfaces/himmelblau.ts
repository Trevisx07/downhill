import { square } from '../maths';
import type { Surface } from './surface';

/** Four equally deep valleys. Only (3, 2) has a short exact form. */
export const himmelblau: Surface = {
  domain: { xMin: -6, xMax: 6, yMin: -6, yMax: 6 },
  minima: [
    { x: 3, y: 2 },
    { x: -2.805118086952745, y: 3.131312518250573 },
    { x: -3.779310253377747, y: -3.28318599128617 },
    { x: 3.584428340330492, y: -1.848126526964404 },
  ],
  start: { x: -0.5, y: -1 },
  value: (x, y) => square(x * x + y - 11) + square(x + y * y - 7),
  gradient: (x, y) => {
    const first = x * x + y - 11;
    const second = x + y * y - 7;
    return { x: 4 * x * first + 2 * second, y: 2 * first + 4 * y * second };
  },
};
