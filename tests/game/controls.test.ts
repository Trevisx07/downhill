import { describe, expect, it } from 'vitest';
import {
  CONTROL_NAMES,
  getScale,
  moveControl,
  moveToTick,
  nudgeControl,
  toPosition,
  toTick,
} from '../../src/game/controls';
import { getFormula } from './helpers';

const level = getFormula('himmelblau');
const start = level.playerSettings;

describe('controls', () => {
  it('puts the learning rate on a log scale from end to end', () => {
    const { min, max } = level.learningRateRange;
    const rateAt = (position: number) =>
      moveControl(start, 'learningRate', position, level).learningRate;
    expect(rateAt(0)).toBeCloseTo(min, 12);
    expect(rateAt(1)).toBeCloseTo(max, 12);
    expect(rateAt(0.5)).toBeCloseTo(Math.sqrt(min * max), 12);
  });

  it('only gives batch sizes that are powers of two', () => {
    const { min, max, ticksPerUnit } = getScale('batchSize');
    const sizes = [];
    for (let position = min; position <= max; position += 1 / ticksPerUnit) {
      sizes.push(moveControl(start, 'batchSize', position, level).batchSize);
    }
    expect(sizes).toEqual([1, 2, 4, 8, 16, 32, 64, 128, 256]);
  });

  it.each(CONTROL_NAMES)('finds the position of a moved %s again', (name) => {
    const { min, max, ticksPerUnit } = getScale(name);
    for (const share of [0, 0.25, 1]) {
      const tick = Math.round((min + share * (max - min)) * ticksPerUnit);
      const position = tick / ticksPerUnit;
      expect(toPosition(name, moveControl(start, name, position, level), level)).toBeCloseTo(
        position,
        9,
      );
    }
  });

  it.each(CONTROL_NAMES)('moves %s with every key press until it reaches the end', (name) => {
    const { min, max } = getScale(name);
    for (const [direction, end] of [
      [1, max],
      [-1, min],
    ] as const) {
      let settings = start;
      let position = toPosition(name, settings, level);
      for (let press = 0; press < 60 && Math.abs(position - end) > 1e-9; press++) {
        settings = nudgeControl(settings, name, direction, level);
        const next = toPosition(name, settings, level);
        expect(Math.sign(next - position)).toBe(direction);
        position = next;
      }
      expect(position).toBeCloseTo(end, 9);
    }
  });

  it.each(CONTROL_NAMES)('keeps exactly the same %s when it is stored as a tick', (name) => {
    const { min, max, ticksPerUnit } = getScale(name);
    for (let tick = Math.round(min * ticksPerUnit); tick <= max * ticksPerUnit; tick++) {
      const moved = moveControl(start, name, tick / ticksPerUnit, level);
      expect(toTick(name, moved, level)).toBe(tick);
      expect(moveToTick(start, name, tick, level)[name]).toBe(moved[name]);
    }
  });

  it('lands on round momentum values, also on the way back from the end', () => {
    const top = nudgeControl({ ...start, momentum: 0.95 }, 'momentum', 1, level);
    expect(top.momentum).toBe(0.99);
    expect(nudgeControl(top, 'momentum', -1, level).momentum).toBeCloseTo(0.95, 12);
  });
});
