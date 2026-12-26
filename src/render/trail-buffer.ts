import { Vector3 } from 'three/webgpu';
import type { HeightField } from './height-field';

/** Trails are cut into short pieces so they follow the ground. */
export const SEGMENT_LENGTH = 0.06;
export const FLOATS_PER_VECTOR = 4;

/** A range of slots that changed since the last upload. */
export interface SlotRange {
  start: number;
  count: number;
}

interface Track {
  readonly end: Vector3;
  distance: number;
  /** Position in this track's ring of the piece still being drawn. */
  slot: number;
}

/**
 * Trail pieces for several racers in arrays that are allocated once. Each racer owns a ring
 * of slots, and the oldest piece is overwritten when its ring is full. The newest piece is
 * live: it stretches to the racer on every move until it is long enough to keep.
 */
export class TrailBuffer {
  /** Start point, then the distance travelled up to it. */
  readonly starts: Float32Array;
  /** End point, then the racer's number counted from 1. A 0 marks an empty slot. */
  readonly ends: Float32Array;
  /** Ground normal at the middle. The fourth number is unused padding. */
  readonly normals: Float32Array;
  /** Changed slots for each racer. The caller sets counts to 0 after an upload. */
  readonly changes: readonly SlotRange[];
  readonly slotsPerTrack: number;
  readonly #tracks: readonly Track[];
  readonly #next = new Vector3();
  readonly #normal = new Vector3();

  constructor(trackCount: number, slotsPerTrack: number) {
    const length = trackCount * slotsPerTrack * FLOATS_PER_VECTOR;
    this.slotsPerTrack = slotsPerTrack;
    this.starts = new Float32Array(length);
    this.ends = new Float32Array(length);
    this.normals = new Float32Array(length);
    this.#tracks = Array.from({ length: trackCount }, () => ({
      end: new Vector3(),
      distance: 0,
      slot: 0,
    }));
    this.changes = this.#tracks.map(() => ({ start: 0, count: 0 }));
  }

  /** Empties one trail and starts it again at a point on the ground. */
  restart(track: number, x: number, z: number, field: HeightField): void {
    const state = this.#tracks[track];
    state.end.set(x, field.heightAt(x, z), z);
    state.distance = 0;
    state.slot = 0;
    this.clear(track);
  }

  /** Empties one trail. */
  clear(track: number): void {
    const first = track * this.slotsPerTrack;
    this.ends.fill(0, first * FLOATS_PER_VECTOR, (first + this.slotsPerTrack) * FLOATS_PER_VECTOR);
    this.changes[track].start = first;
    this.changes[track].count = this.slotsPerTrack;
  }

  /** Extends a trail over the ground to a new point. */
  moveTo(track: number, x: number, z: number, field: HeightField): void {
    const state = this.#tracks[track];
    let remaining = Math.hypot(x - state.end.x, z - state.end.z);
    while (remaining >= SEGMENT_LENGTH) {
      const share = SEGMENT_LENGTH / remaining;
      const nextX = state.end.x + share * (x - state.end.x);
      const nextZ = state.end.z + share * (z - state.end.z);
      this.#next.set(nextX, field.heightAt(nextX, nextZ), nextZ);
      this.#writeLivePiece(track, field);
      state.distance += state.end.distanceTo(this.#next);
      state.end.copy(this.#next);
      state.slot = (state.slot + 1) % this.slotsPerTrack;
      remaining -= SEGMENT_LENGTH;
    }
    this.#next.set(x, field.heightAt(x, z), z);
    this.#writeLivePiece(track, field);
  }

  #writeLivePiece(track: number, field: HeightField): void {
    const { end, distance, slot } = this.#tracks[track];
    const index = track * this.slotsPerTrack + slot;
    const offset = index * FLOATS_PER_VECTOR;
    field.normalAt((end.x + this.#next.x) / 2, (end.z + this.#next.z) / 2, this.#normal);

    end.toArray(this.starts, offset);
    this.starts[offset + 3] = distance;
    this.#next.toArray(this.ends, offset);
    this.ends[offset + 3] = end.equals(this.#next) ? 0 : track + 1;
    this.#normal.toArray(this.normals, offset);
    this.#markChanged(track, index);
  }

  #markChanged(track: number, index: number): void {
    const change = this.changes[track];
    if (change.count === 0) {
      change.start = index;
      change.count = 1;
      return;
    }
    const start = Math.min(change.start, index);
    const end = Math.max(change.start + change.count, index + 1);
    change.start = start;
    change.count = end - start;
  }
}
