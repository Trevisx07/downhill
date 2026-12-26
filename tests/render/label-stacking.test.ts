import { expect, it } from 'vitest';
import { stackLabels } from '../../src/render/label-stacking';

function stack(points: { x: number; y: number }[], ballSize = 0): number[] {
  const lifts = points.map(() => 0);
  stackLabels(
    points.map((point) => ({ ...point, width: 1 })),
    lifts,
    ballSize,
  );
  return lifts;
}

it('leaves labels alone when they are apart', () => {
  expect(
    stack([
      { x: 0, y: 0 },
      { x: 2, y: 0 },
      { x: 0, y: 3 },
    ]),
  ).toEqual([0, 0, 0]);
});

it('stacks labels at the same spot, one height apart', () => {
  expect(stack(Array.from({ length: 4 }, () => ({ x: 1, y: 1 })))).toEqual([0, 1, 2, 3]);
});

it('never leaves two labels overlapping', () => {
  const points = [0, 0.4, -0.3, 0.9].map((y, i) => ({ x: i * 0.2, y }));
  const heights = stack(points).map((lift, i) => points[i].y + lift);
  heights.sort((a, b) => a - b);
  for (let i = 1; i < heights.length; i++) {
    expect(heights[i] - heights[i - 1]).toBeGreaterThanOrEqual(1 - 1e-9);
  }
});

it('lifts a label that would cover the player, and only when there is a ball to cover', () => {
  const points = [
    { x: 0, y: 5 },
    { x: 0.2, y: 3.5 },
  ];
  expect(stack(points)).toEqual([0, 0]);
  const [, lift] = stack(points, 2);
  expect(3.5 + lift).toBeGreaterThanOrEqual(6);
});
