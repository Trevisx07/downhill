import { square } from '../maths';
import type { Surface } from './surface';

/** A long curved valley. Reaching the floor is easy, following it to (1, 1) is slow. */
export const rosenbrock: Surface = {
  domain: { xMin: -2, xMax: 2, yMin: -1, yMax: 3 },
  minima: [{ x: 1, y: 1 }],
  start: { x: -1.2, y: 1 },
  value: (x, y) => square(1 - x) + 100 * square(y - x * x),
  gradient: (x, y) => ({
    x: -2 * (1 - x) - 400 * x * (y - x * x),
    y: 200 * (y - x * x),
  }),
};
