import { describe, expect, it } from 'vitest';
import { SEGMENT_LENGTH, TrailBuffer } from '../../src/render/trail-buffer';
import { createSlope } from './test-field';

const field = createSlope(0.3);

function readPiece(buffer: TrailBuffer, slot: number) {
  const [x, y, z, distance] = buffer.starts.slice(slot * 4, slot * 4 + 4);
  const [endX, endY, endZ, racer] = buffer.ends.slice(slot * 4, slot * 4 + 4);
  return { x, y, z, distance, endX, endY, endZ, racer };
}

describe('TrailBuffer', () => {
  it('cuts a move into joined pieces that lie on the ground', () => {
    const buffer = new TrailBuffer(1, 100);
    buffer.restart(0, 0, 0, field);
    buffer.moveTo(0, 1, 0, field);
    const count = Math.ceil(1 / SEGMENT_LENGTH);
    for (let slot = 0; slot < count; slot++) {
      const piece = readPiece(buffer, slot);
      expect(piece.racer).toBe(1);
      expect(piece.y).toBeCloseTo(field.heightAt(piece.x, piece.z), 5);
      if (slot > 0) {
        const before = readPiece(buffer, slot - 1);
        expect(piece.x).toBeCloseTo(before.endX, 5);
        const length = Math.hypot(before.endX - before.x, before.endY - before.y);
        expect(piece.distance).toBeCloseTo(before.distance + length, 4);
      }
    }
    expect(readPiece(buffer, count - 1).endX).toBeCloseTo(1, 5);
    expect(readPiece(buffer, count).racer).toBe(0);
  });

  it('stretches the live piece instead of adding one for every small move', () => {
    const buffer = new TrailBuffer(1, 100);
    buffer.restart(0, 0, 0, field);
    for (let i = 1; i <= 5; i++) buffer.moveTo(0, (i * SEGMENT_LENGTH) / 6, 0, field);
    expect(readPiece(buffer, 0).endX).toBeCloseTo((5 * SEGMENT_LENGTH) / 6, 5);
    expect(readPiece(buffer, 1).racer).toBe(0);
  });

  it('overwrites the oldest pieces when full, without new arrays or touching a neighbour', () => {
    const buffer = new TrailBuffer(2, 10);
    const { starts } = buffer;
    buffer.restart(0, 0, 0, field);
    buffer.restart(1, 0, 0, field);
    for (let lap = 0; lap < 5; lap++) {
      buffer.moveTo(0, 2, 0, field);
      buffer.moveTo(0, 0, 0, field);
    }
    expect(buffer.starts).toBe(starts);
    for (let slot = 0; slot < 10; slot++) expect(readPiece(buffer, slot).racer).toBe(1);
    for (let slot = 10; slot < 20; slot++) expect(readPiece(buffer, slot).racer).toBe(0);
  });

  it('reports only the slots that changed', () => {
    const buffer = new TrailBuffer(2, 100);
    buffer.restart(1, 0, 0, field);
    expect(buffer.changes[1]).toEqual({ start: 100, count: 100 });
    buffer.changes[1].count = 0;
    buffer.moveTo(1, 2.5 * SEGMENT_LENGTH, 0, field);
    expect(buffer.changes[1]).toEqual({ start: 100, count: 3 });
    expect(buffer.changes[0].count).toBe(0);
  });

  it('hides a piece with no length', () => {
    const buffer = new TrailBuffer(1, 10);
    buffer.restart(0, 1, 1, field);
    buffer.moveTo(0, 1, 1, field);
    expect(readPiece(buffer, 0).racer).toBe(0);
  });
});
