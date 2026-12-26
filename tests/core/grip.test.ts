import { describe, expect, it } from 'vitest';
import { createOptimizerMemory, optimizers } from '../../src/core/optimizers';
import { estimateCurvature, gripLoad, largestEigenvalue } from '../../src/core/race/grip';
import { himmelblau } from '../../src/core/surfaces/himmelblau';
import { rastrigin } from '../../src/core/surfaces/rastrigin';
import { rosenbrock } from '../../src/core/surfaces/rosenbrock';
import type { Surface } from '../../src/core/surfaces/surface';

/** f = (a x^2 + b y^2) / 2 + c x y, whose Hessian is [[a, c], [c, b]] everywhere. */
function createQuadratic(a: number, b: number, c = 0): Surface {
  return {
    domain: { xMin: -4, xMax: 4, yMin: -4, yMax: 4 },
    minima: [{ x: 0, y: 0 }],
    start: { x: 1, y: 1 },
    value: (x, y) => (a * x * x + b * y * y) / 2 + c * x * y,
    gradient: (x, y) => ({ x: a * x + c * y, y: b * y + c * x }),
  };
}

/** Distance from the bottom after many steps of our momentum rule, without noise. */
function runMomentum(surface: Surface, learningRate: number, momentum: number): number {
  let parameters = Float64Array.of(surface.start.x, surface.start.y);
  let memory = createOptimizerMemory(2);
  for (let step = 0; step < 4000; step++) {
    const slope = surface.gradient(parameters[0], parameters[1]);
    const settings = { learningRate, momentum };
    const next = optimizers.momentum(
      parameters,
      Float64Array.of(slope.x, slope.y),
      memory,
      settings,
    );
    parameters = Float64Array.from(next.parameters);
    memory = next.memory;
  }
  return Math.hypot(parameters[0], parameters[1]);
}

function measure(surface: Surface, x: number, y: number): number {
  return largestEigenvalue(estimateCurvature(surface, { x, y }));
}

describe('curvature', () => {
  it.each([
    [createQuadratic(3, 50), 50],
    [createQuadratic(50, 3), 50],
    [createQuadratic(2, 2, 1), 3],
    [createQuadratic(-4, -9), -4],
    [createQuadratic(0, 0), 0],
  ])('finds the largest eigenvalue of quadratic %#', (surface, expected) => {
    expect(measure(surface, 0.7, -1.3)).toBeCloseTo(expected, 6);
  });

  it('matches the exact second derivatives of the level surfaces', () => {
    // Rastrigin: 2 + 40 pi^2 cos(2 pi x) at a dip. Rosenbrock at (1, 1): [[802, -400], [-400, 200]].
    expect(measure(rastrigin, 0, 0)).toBeCloseTo(2 + 40 * Math.PI ** 2, 2);
    expect(measure(rosenbrock, 1, 1)).toBeCloseTo(501 + Math.hypot(301, 400), 2);
    // Himmelblau at (3, 2): [[74, 20], [20, 34]].
    expect(measure(himmelblau, 3, 2)).toBeCloseTo(54 + Math.hypot(20, 20), 4);
  });
});

describe('grip load', () => {
  it('is 1 exactly at the limit, and 0 where the ground does not curve up', () => {
    expect(gripLoad((2 * 1.9) / 80, 0.9, 80)).toBeCloseTo(1, 12);
    expect(gripLoad(0.1, 0.9, 0)).toBe(0);
    expect(gripLoad(0.1, 0.9, -30)).toBe(0);
    expect(gripLoad(0.1, 0.9, Number.NaN)).toBe(0);
  });

  it.each([0, 0.5, 0.9])('separates settling from diverging at momentum %d', (momentum) => {
    const surface = createQuadratic(3, 50, 4);
    const eigenvalue = measure(surface, 1, 1);
    const limit = (2 * (1 + momentum)) / eigenvalue;
    expect(gripLoad(0.99 * limit, momentum, eigenvalue)).toBeLessThan(1);
    expect(runMomentum(surface, 0.99 * limit, momentum)).toBeLessThan(1e-3);
    expect(gripLoad(1.01 * limit, momentum, eigenvalue)).toBeGreaterThan(1);
    expect(runMomentum(surface, 1.01 * limit, momentum)).toBeGreaterThan(1e3);
  });
});
