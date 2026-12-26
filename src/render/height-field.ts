import type { Vector3 } from 'three/webgpu';
import type { TerrainShape } from './level-terrain';

/** Width and depth of the terrain block in world units. It is centred on the origin. */
export const BLOCK_SIZE = 10;
export const HALF_BLOCK = BLOCK_SIZE / 2;

/**
 * The visible surface in world space, with y up. Parameter x runs along world x, and
 * parameter y runs away from the default camera, along negative world z.
 */
export class HeightField {
  readonly size: number;
  readonly peakHeight: number;
  /** World heights, row by row. The terrain mesh uses these same numbers. */
  readonly heights: Float32Array;
  readonly #domain: TerrainShape['grid']['domain'];
  readonly #cell: number;

  constructor({ grid, peakHeight }: TerrainShape) {
    this.size = grid.size;
    this.peakHeight = peakHeight;
    this.heights = grid.heights.map((height) => height * peakHeight);
    this.#domain = grid.domain;
    this.#cell = BLOCK_SIZE / (grid.size - 1);
  }

  /** The same field with every world height replaced. */
  withHeights(replace: (height: number, index: number) => number): HeightField {
    const { size, peakHeight } = this;
    const heights = this.heights.map((height, i) => replace(height, i) / peakHeight);
    return new HeightField({ grid: { size, domain: this.#domain, heights }, peakHeight });
  }

  toWorldX(x: number): number {
    const { xMin, xMax } = this.#domain;
    return ((x - xMin) / (xMax - xMin)) * BLOCK_SIZE - HALF_BLOCK;
  }

  toWorldZ(y: number): number {
    const { yMin, yMax } = this.#domain;
    return HALF_BLOCK - ((y - yMin) / (yMax - yMin)) * BLOCK_SIZE;
  }

  /**
   * Height of the drawn triangle at a world position. Every grid cell is split along the
   * diagonal from its low-column, high-row corner to its high-column, low-row corner, as in
   * the terrain mesh. Positions outside the block use the nearest edge.
   */
  heightAt(worldX: number, worldZ: number): number {
    const last = this.size - 1;
    const across = clamp((worldX + HALF_BLOCK) / this.#cell, 0, last);
    const up = clamp((HALF_BLOCK - worldZ) / this.#cell, 0, last);
    const column = Math.min(Math.floor(across), last - 1);
    const row = Math.min(Math.floor(up), last - 1);
    const u = across - column;
    const v = up - row;

    const corner = row * this.size + column;
    const right = this.heights[corner + 1];
    const above = this.heights[corner + this.size];
    if (u + v <= 1) {
      const near = this.heights[corner];
      return near + u * (right - near) + v * (above - near);
    }
    const far = this.heights[corner + this.size + 1];
    return far + (1 - u) * (above - far) + (1 - v) * (right - far);
  }

  /** Smooth upward normal, from the slope across the neighbouring cells. */
  normalAt(worldX: number, worldZ: number, target: Vector3): Vector3 {
    const reach = this.#cell;
    const left = Math.max(worldX - reach, -HALF_BLOCK);
    const right = Math.min(worldX + reach, HALF_BLOCK);
    const back = Math.max(worldZ - reach, -HALF_BLOCK);
    const front = Math.min(worldZ + reach, HALF_BLOCK);
    const slopeX = (this.heightAt(right, worldZ) - this.heightAt(left, worldZ)) / (right - left);
    const slopeZ = (this.heightAt(worldX, front) - this.heightAt(worldX, back)) / (front - back);
    return target.set(-slopeX, 1, -slopeZ).normalize();
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
