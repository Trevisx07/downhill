import { describe, expect, it } from 'vitest';
import { type Level, levels } from '../../src/core/race/levels';
import { type Racer, createRacer } from '../../src/core/race/racer';
import { HALF_BLOCK } from '../../src/render/height-field';
import { RacerMotion } from '../../src/render/racer-motion';
import { createSlope } from './test-field';

const FRAME = 1 / 60;
const field = createSlope(0.2);
const level: Level = levels[0];

function racerAt(x: number, y: number, status: Racer['status'] = 'running'): Racer {
  const racer = createRacer('player', 'momentum', level.playerSettings, level);
  return { ...racer, position: { x, y }, status };
}

describe('RacerMotion', () => {
  it('blends between steps and stays exactly on the ground', () => {
    const motion = new RacerMotion();
    motion.reset(racerAt(0, 0), field);
    motion.step(racerAt(1, 2), field);
    for (const progress of [0, 0.25, 0.5, 1]) {
      motion.update(progress, FRAME, field);
      expect(motion.position.x).toBeCloseTo(progress, 6);
      expect(motion.position.z).toBeCloseTo(-2 * progress, 6);
      expect(motion.position.y).toBe(field.heightAt(motion.position.x, motion.position.z));
    }
  });

  it('does not jump when one step ends and the next begins', () => {
    const motion = new RacerMotion();
    motion.reset(racerAt(0, 0), field);
    motion.step(racerAt(1, 0), field);
    motion.update(1, FRAME, field);
    motion.step(racerAt(1.5, 0), field);
    motion.update(0, FRAME, field);
    expect(motion.movement.length()).toBeCloseTo(0, 6);
  });

  it('falls off the edge only after reaching it, moving outwards and down', () => {
    const motion = new RacerMotion();
    motion.reset(racerAt(3, 0), field);
    motion.step(racerAt(5, 0, 'escaped'), field);
    motion.update(0.5, FRAME, field);
    expect(motion.isOnSurface).toBe(true);

    motion.step(racerAt(5, 0, 'escaped'), field);
    const edgeHeight = field.heightAt(HALF_BLOCK, 0);
    for (let i = 0; i < 30; i++) motion.update(0, FRAME, field);
    expect(motion.isOnSurface).toBe(false);
    expect(motion.position.x).toBeGreaterThan(HALF_BLOCK + 0.5);
    expect(motion.position.y).toBeLessThan(edgeHeight - 0.5);

    for (let i = 0; i < 300; i++) motion.update(0, FRAME, field);
    expect(motion.visibility).toBe(0);
    expect(motion.position.toArray().every(Number.isFinite)).toBe(true);
  });

  it('starts clean after a reset', () => {
    const motion = new RacerMotion();
    motion.reset(racerAt(5, 0), field);
    motion.step(racerAt(5, 0, 'escaped'), field);
    motion.update(0, 1, field);
    motion.reset(racerAt(0, 0), field);
    motion.update(0, FRAME, field);
    expect(motion.isOnSurface).toBe(true);
    expect(motion.visibility).toBe(1);
    expect(motion.position.x).toBe(0);
  });
});
