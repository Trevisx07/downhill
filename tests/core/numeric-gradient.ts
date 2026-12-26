/** Fourth-order central difference of a function of one number. */
export function centralDifference(f: (x: number) => number, x: number, step: number): number {
  const near = f(x + step) - f(x - step);
  const far = f(x + 2 * step) - f(x - 2 * step);
  return (8 * near - far) / (12 * step);
}

/**
 * Below this size a gradient is compared on an absolute scale. Rounding in the loss limits a
 * central difference to about 1e-13, which would swamp the relative error of a gradient that
 * is itself close to 1e-9.
 */
const SMALLEST_SCALE = 1e-6;

export function relativeError(actual: number, expected: number): number {
  const scale = Math.max(Math.abs(actual), Math.abs(expected), SMALLEST_SCALE);
  return Math.abs(actual - expected) / scale;
}
