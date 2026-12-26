import { cos, sin } from '../maths';
import type { Surface } from './surface';

const RIPPLE_HEIGHT = 10;
const TURN = 2 * Math.PI;

/** A bowl covered in ripples. Only the centre dip is the global minimum. */
export const rastrigin: Surface = {
  domain: { xMin: -5.12, xMax: 5.12, yMin: -5.12, yMax: 5.12 },
  minima: [{ x: 0, y: 0 }],
  start: { x: 2.4, y: -1.6 },
  value: (x, y) =>
    2 * RIPPLE_HEIGHT +
    (x * x - RIPPLE_HEIGHT * cos(TURN * x)) +
    (y * y - RIPPLE_HEIGHT * cos(TURN * y)),
  gradient: (x, y) => ({
    x: 2 * x + RIPPLE_HEIGHT * TURN * sin(TURN * x),
    y: 2 * y + RIPPLE_HEIGHT * TURN * sin(TURN * y),
  }),
};
