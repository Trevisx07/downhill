import { describe, expect, it } from 'vitest';
import { cos, exp, hypot, log, log1p, pow, sin, tanh } from '../../src/core/maths';
import { Random } from '../../src/core/random';

const COUNT = 200_000;
/** A few units in the last place. The built-in functions are no more exact than this. */
const RELATIVE = 2e-15;

/** The worst relative error over random inputs. Results below `floor` are compared absolutely. */
function findWorstError(
  ours: (x: number) => number,
  builtIn: (x: number) => number,
  [from, to]: readonly [number, number],
  floor = 0,
): number {
  const random = new Random(1);
  let worst = 0;
  for (let i = 0; i < COUNT; i++) {
    const x = from + (to - from) * random.uniform();
    const expected = builtIn(x);
    const scale = Math.max(Math.abs(expected), floor);
    if (scale > 0) worst = Math.max(worst, Math.abs(ours(x) - expected) / scale);
  }
  return worst;
}

describe('our maths functions', () => {
  it.each<[string, (x: number) => number, (x: number) => number, [number, number], number?]>([
    ['tanh, small', tanh, Math.tanh, [-1e-3, 1e-3]],
    ['tanh, middle', tanh, Math.tanh, [-3, 3]],
    ['tanh, large', tanh, Math.tanh, [-40, 40]],
    ['exp, small', exp, Math.exp, [-1, 1]],
    ['exp, large', exp, Math.exp, [-700, 700]],
    ['log, near 1', log, Math.log, [0.5, 2]],
    ['log, small', log, Math.log, [1e-12, 1e-3]],
    ['log, large', log, Math.log, [1, 1e12]],
    ['log1p, small', log1p, Math.log1p, [0, 1e-6]],
    ['log1p, large', log1p, Math.log1p, [0, 1e4]],
    // Close to a multiple of pi the result is nearly 0, and only the absolute error matters.
    ['sin', sin, Math.sin, [-1000, 1000], 0.01],
    ['cos', cos, Math.cos, [-1000, 1000], 0.01],
  ])('%s matches the built-in one', (_name, ours, builtIn, range, floor) => {
    expect(findWorstError(ours, builtIn, range, floor)).toBeLessThan(RELATIVE);
  });

  it('pow matches over the learning rates and the slider positions', () => {
    for (const ratio of [10, 100, 1000, 1e4]) {
      const worst = findWorstError(
        (x) => pow(ratio, x),
        (x) => Math.pow(ratio, x),
        [-1, 1],
      );
      expect(worst).toBeLessThan(5e-15);
    }
  });

  it('hypot matches for ordinary lengths', () => {
    const worst = findWorstError(
      (x) => hypot(x, 3),
      (x) => Math.hypot(x, 3),
      [-1e3, 1e3],
    );
    expect(worst).toBeLessThan(RELATIVE);
  });

  it.each([
    [exp, Math.exp],
    [log, Math.log],
    [log1p, Math.log1p],
    [tanh, Math.tanh],
    [sin, Math.sin],
    [cos, Math.cos],
  ])('handles the edges like the built-in one: %#', (ours, builtIn) => {
    for (const x of [0, 1, 5e-324, 1e-300, 1e300, 710, -746, Infinity, -Infinity, Number.NaN]) {
      // A turn of 1e300 radians has no useful sine.
      if ((ours === sin || ours === cos) && Math.abs(x) === 1e300) continue;
      const expected = builtIn(x);
      if (Number.isFinite(expected)) expect(ours(x)).toBeCloseTo(expected, 12);
      else expect(ours(x)).toBe(expected);
    }
  });

  it('is exact where the answer is known', () => {
    expect([exp(0), log(1), tanh(0), sin(0), cos(0), pow(7, 0)]).toEqual([1, 0, 0, 0, 1, 1]);
    expect(tanh(-0.3)).toBe(-tanh(0.3));
  });
});
