import { describe, expect, it } from 'vitest';
import { DATASET_NAMES, createDataset } from '../../src/core/datasets';
import { Random } from '../../src/core/random';

const COUNT = 50_000;

function draw(count: number, next: () => number): number[] {
  return Array.from({ length: count }, next);
}

function mean(values: number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

describe('Random', () => {
  it('repeats for the same seed and differs for another', () => {
    const sequence = (seed: number) => {
      const random = new Random(seed);
      return draw(20, () => random.uniform());
    };
    expect(sequence(5)).toEqual(sequence(5));
    expect(sequence(5)).not.toEqual(sequence(6));
  });

  it('samples uniformly from 0 up to 1', () => {
    const random = new Random(1);
    const values = draw(COUNT, () => random.uniform());
    expect(Math.min(...values)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...values)).toBeLessThan(1);
    expect(mean(values)).toBeCloseTo(0.5, 2);
    expect(mean(values.map((v) => (v - 0.5) ** 2))).toBeCloseTo(1 / 12, 2);
  });

  it('samples a standard normal', () => {
    const random = new Random(1);
    const values = draw(COUNT, () => random.normal());
    expect(Math.abs(mean(values))).toBeLessThan(0.02);
    expect(Math.abs(mean(values.map((v) => v ** 2)) - 1)).toBeLessThan(0.03);
    expect(Math.abs(mean(values.map((v) => v ** 4)) - 3)).toBeLessThan(0.2);
  });

  it('gives named streams that do not depend on earlier draws or on each other', () => {
    const used = new Random(9);
    used.uniform();
    const a = used.stream('a');
    const b = new Random(9).stream('b');
    const aValues = draw(COUNT, () => a.normal());
    const bValues = draw(COUNT, () => b.normal());

    const freshA = new Random(9).stream('a');
    expect(aValues.slice(0, 20)).toEqual(draw(20, () => freshA.normal()));
    expect(Math.abs(mean(aValues.map((value, i) => value * bValues[i])))).toBeLessThan(0.02);
  });

  it.each([-1, 1.5, Number.NaN, 2 ** 32])('rejects %d as a seed', (seed) => {
    expect(() => new Random(seed)).toThrow(RangeError);
  });
});

describe('createDataset', () => {
  it.each(DATASET_NAMES)('makes balanced, repeatable %s', (name) => {
    const create = (seed: number) => createDataset(name, 100, 0.1, new Random(seed));
    const dataset = create(3);
    expect(dataset).toEqual(create(3));
    expect(dataset).not.toEqual(create(4));
    expect(dataset.points).toHaveLength(200);
    expect(dataset.points.every((value) => Math.abs(value) < 2)).toBe(true);
    expect(mean(Array.from(dataset.labels))).toBe(0.5);
  });
});
