import { describe, expect, it } from 'vitest';
import { createDisplayHeight } from '../../src/core/display-height';
import { levels } from '../../src/core/race/levels';
import { Random } from '../../src/core/random';
import { himmelblau } from '../../src/core/surfaces/himmelblau';
import { contains } from '../../src/core/surfaces/surface';
import { centralDifference } from './numeric-gradient';

describe.each(levels)('$name surface', ({ surface, heightSoftness }) => {
  const { xMin, xMax, yMin, yMax } = surface.domain;

  it('has an analytic gradient that matches central differences', () => {
    const random = new Random(1);
    for (let i = 0; i < 200; i++) {
      const x = xMin + (xMax - xMin) * random.uniform();
      const y = yMin + (yMax - yMin) * random.uniform();
      const { x: dx, y: dy } = surface.gradient(x, y);
      const numericX = centralDifference((value) => surface.value(value, y), x, 1e-3);
      const numericY = centralDifference((value) => surface.value(x, value), y, 1e-3);
      const scale = Math.max(1, Math.hypot(dx, dy));
      expect(Math.hypot(dx - numericX, dy - numericY) / scale).toBeLessThan(1e-6);
    }
  });

  it('has a loss and a slope of about 0 at every known minimum', () => {
    for (const { x, y } of surface.minima) {
      const slope = surface.gradient(x, y);
      expect(surface.value(x, y)).toBeLessThan(1e-20);
      expect(Math.hypot(slope.x, slope.y)).toBeLessThan(1e-10);
    }
  });

  it('starts inside its domain and well above the floor', () => {
    expect(contains(surface.domain, surface.start)).toBe(true);
    expect(surface.value(surface.start.x, surface.start.y)).toBeGreaterThan(1);
  });

  it('has a display height that rises with the loss, from 0 to about 1', () => {
    const height = createDisplayHeight(surface, heightSoftness);
    const heights = [0, 0.01, 0.1, 1, 10, 50].map(height);
    expect(heights[0]).toBe(0);
    for (let i = 1; i < heights.length; i++) expect(heights[i]).toBeGreaterThan(heights[i - 1]);

    const corner = height(surface.value(xMin, yMin));
    expect(corner).toBeLessThanOrEqual(1);
  });
});

it('Himmelblau lists four separate minima', () => {
  expect(new Set(himmelblau.minima.map(({ x, y }) => `${x},${y}`)).size).toBe(4);
});
