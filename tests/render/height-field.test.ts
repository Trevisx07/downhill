import { Raycaster, Mesh, MeshBasicMaterial, Vector3 } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { Random } from '../../src/core/random';
import { HALF_BLOCK, HeightField } from '../../src/render/height-field';
import { sampleHeightGrid } from '../../src/render/height-grid';
import { createTerrainGeometry } from '../../src/render/terrain-geometry';
import { createSlope, levelFields } from './test-field';

const DOWN = new Vector3(0, -1, 0);

describe('height sampling', () => {
  it('matches rays cast against the drawn triangles, on a rough grid', () => {
    const random = new Random(1);
    const domain = { xMin: 0, xMax: 1, yMin: 0, yMax: 1 };
    const grid = sampleHeightGrid(12, domain, () => random.uniform());
    const field = new HeightField({ grid, peakHeight: 3 });
    const mesh = new Mesh(createTerrainGeometry(field), new MeshBasicMaterial());
    for (let i = 0; i < 300; i++) {
      const x = (random.uniform() - 0.5) * 9.99;
      const z = (random.uniform() - 0.5) * 9.99;
      const [hit] = new Raycaster(new Vector3(x, 10, z), DOWN).intersectObject(mesh);
      expect(field.heightAt(x, z)).toBeCloseTo(hit.point.y, 5);
    }
  });

  it.each(levelFields)('puts the mesh and the sampler at the same height on $name', ({ field }) => {
    const { array } = createTerrainGeometry(field).getAttribute('position');
    for (let vertex = 0; vertex < field.size ** 2; vertex += 97) {
      const [x, y, z] = array.slice(vertex * 3, vertex * 3 + 3);
      expect(field.heightAt(x, z)).toBeCloseTo(y, 4);
    }
  });

  it.each(levelFields)('places the minima of $name in the right spot', ({ level, field }) => {
    for (const { x, y } of level.surface.minima) {
      expect(field.heightAt(field.toWorldX(x), field.toWorldZ(y))).toBeLessThan(0.03);
    }
  });

  it('uses the nearest edge outside the block', () => {
    const field = createSlope(0.2);
    expect(field.heightAt(50, 0)).toBeCloseTo(field.heightAt(HALF_BLOCK, 0), 6);
  });

  it('gives the true normal of a slope, also at the edge', () => {
    const field = createSlope(0.5);
    const expected = new Vector3(-0.5, 1, 0).normalize();
    for (const x of [-HALF_BLOCK, 0.3, HALF_BLOCK]) {
      expect(field.normalAt(x, 0, new Vector3()).distanceTo(expected)).toBeLessThan(1e-4);
    }
  });
});

describe('terrain geometry', () => {
  it('has the same normals as the height field, also at the edges', () => {
    const [{ field }] = levelFields;
    const geometry = createTerrainGeometry(field);
    const position = geometry.getAttribute('position');
    const normal = geometry.getAttribute('normal');
    const [stated, expected] = [new Vector3(), new Vector3()];
    for (let vertex = 0; vertex < field.size ** 2; vertex += 61) {
      field.normalAt(position.getX(vertex), position.getZ(vertex), expected);
      expect(stated.fromBufferAttribute(normal, vertex).distanceTo(expected)).toBeLessThan(0.01);
    }
  });

  it('grows out of a coarser ground without a jump', () => {
    const coarse = createSlope(0.1);
    const [{ field }] = levelFields;
    const geometry = createTerrainGeometry(field, coarse);
    const position = geometry.getAttribute('position');
    const before = geometry.getAttribute('before');
    for (let vertex = 0; vertex < field.size ** 2; vertex += 61) {
      const height = coarse.heightAt(position.getX(vertex), position.getZ(vertex));
      expect(before.getX(vertex)).toBeCloseTo(height, 5);
      expect(before.getY(vertex)).toBeCloseTo(0.1, 2);
      expect(before.getZ(vertex)).toBeCloseTo(0, 2);
    }
  });

  it('faces every surface triangle up and every skirt outwards', () => {
    const geometry = createTerrainGeometry(createSlope(0.1));
    const position = geometry.getAttribute('position');
    const normal = geometry.getAttribute('normal');
    const index = geometry.getIndex();
    if (!index) throw new Error('The terrain needs an index');
    const corners = [new Vector3(), new Vector3(), new Vector3()];
    const stated = new Vector3();
    for (let i = 0; i < index.count; i += 3) {
      corners.forEach((corner, k) => corner.fromBufferAttribute(position, index.getX(i + k)));
      stated.fromBufferAttribute(normal, index.getX(i));
      const [a, b, c] = corners;
      const face = b.clone().sub(a).cross(c.clone().sub(a));
      expect(face.dot(stated)).toBeGreaterThanOrEqual(0);
    }
  });
});
