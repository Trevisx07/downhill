import { Vector3 } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { Random } from '../../src/core/random';
import { CameraRig, LOWEST_CLEARANCE } from '../../src/render/camera-rig';
import { createSlope, levelFields } from './test-field';

const FRAME = 1 / 60;
const STILL = new Vector3();

describe('CameraRig', () => {
  it.each(levelFields)('never goes below the ground on $name, however it is moved', ({ field }) => {
    const random = new Random(1);
    const rig = new CameraRig(false);
    const racer = new Vector3(1, field.heightAt(1, 1), 1);
    rig.start(racer, field, true);
    for (let i = 0; i < 1500; i++) {
      if (i % 40 === 0) rig.look(6 * random.normal(), 2 * random.normal());
      if (i % 60 === 0) rig.zoom(random.uniform() * 2);
      if (i % 200 === 0) rig.setMode(random.uniform() < 0.5 ? 'chase' : 'overview');
      racer.x = 5 * Math.sin(i / 90);
      racer.z = 5 * Math.cos(i / 130);
      racer.y = field.heightAt(racer.x, racer.z);
      rig.update(FRAME, racer, STILL, field);
      const { x, y, z } = rig.position;
      expect(y).toBeGreaterThanOrEqual(field.heightAt(x, z) + LOWEST_CLEARANCE - 1e-9);
    }
  });

  it.each(levelFields)('keeps a clear view of the ball on $name', ({ field }) => {
    const rig = new CameraRig(true);
    for (let i = 0; i < 60; i++) {
      const x = 4 * Math.sin(i);
      const z = 4 * Math.cos(1.7 * i);
      const racer = new Vector3(x, field.heightAt(x, z), z);
      rig.start(racer, field, false);
      rig.update(FRAME, racer, STILL, field);
      const ball = racer.clone().setY(racer.y + 0.2);
      for (let share = 0.05; share < 1; share += 0.05) {
        const point = ball.clone().lerp(rig.position, share);
        expect(point.y).toBeGreaterThan(field.heightAt(point.x, point.z));
      }
    }
  });

  it('faces downhill at the start', () => {
    const field = createSlope(0.3);
    const rig = new CameraRig(true);
    const racer = new Vector3(0, field.heightAt(0, 0), 0);
    rig.start(racer, field, false);
    rig.update(FRAME, racer, STILL, field);
    expect(rig.position.x).toBeGreaterThan(racer.x);
    expect(rig.target.x).toBeLessThan(racer.x);
  });

  it('sweeps once, ends smoothly and can be skipped by looking around', () => {
    const field = createSlope(0.1);
    const racer = new Vector3(0, field.heightAt(0, 0), 0);
    const rig = new CameraRig(false);
    rig.start(racer, field, true);
    expect(rig.isSweeping).toBe(true);
    const before = new Vector3();
    let largestJump = 0;
    for (let i = 0; i < 400; i++) {
      before.copy(rig.position);
      rig.update(FRAME, racer, STILL, field);
      if (i > 0) largestJump = Math.max(largestJump, before.distanceTo(rig.position));
    }
    expect(rig.isSweeping).toBe(false);
    expect(largestJump).toBeLessThan(0.5);

    rig.start(racer, field, true);
    rig.look(0.1, 0);
    expect(rig.isSweeping).toBe(false);
  });

  it('cuts instead of sweeping or gliding when reduced motion is preferred', () => {
    const field = createSlope(0.1);
    const racer = new Vector3(0, field.heightAt(0, 0), 0);
    const rig = new CameraRig(true);
    rig.start(racer, field, true);
    expect(rig.isSweeping).toBe(false);
    rig.setMode('overview');
    rig.update(FRAME, racer, STILL, field);
    const firstFrame = rig.position.clone();
    rig.update(FRAME, racer, STILL, field);
    expect(rig.position.distanceTo(firstFrame)).toBeCloseTo(0, 9);
  });
});
