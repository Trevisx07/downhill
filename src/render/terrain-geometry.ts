import { BufferAttribute, BufferGeometry } from 'three/webgpu';
import { BLOCK_SIZE, HALF_BLOCK, type HeightField } from './height-field';

/** How far the block reaches below the lowest valley. */
const BLOCK_DEPTH = 0.8;

/**
 * One mesh for the whole block: the surface, then four skirts with their own vertices so
 * the cut edge stays sharp. The `side` attribute is 1 on the skirts and 0 on the surface. The
 * `before` attribute holds the height of the ground that this one grows out of, and its slope
 * along x and z.
 */
export function createTerrainGeometry(
  field: HeightField,
  before: HeightField | null = null,
): BufferGeometry {
  const { size } = field;
  const surfaceCount = size * size;
  const vertexCount = surfaceCount + 4 * 2 * size;
  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  const sides = new Float32Array(vertexCount);
  const befores = new Float32Array(vertexCount * 3);
  const indices = new Uint32Array(((size - 1) ** 2 + 4 * (size - 1)) * 6);

  for (let row = 0; row < size; row++) {
    for (let column = 0; column < size; column++) {
      const start = (row * size + column) * 3;
      positions[start] = placeColumn(column, size);
      positions[start + 1] = field.heights[row * size + column];
      positions[start + 2] = placeRow(row, size);
    }
  }
  writeNormals(field.heights, size, normals);
  if (before) writeBefores(before, size, befores);

  let nextIndex = 0;
  const addQuad = (a: number, b: number, c: number, d: number) => {
    indices[nextIndex++] = a;
    indices[nextIndex++] = b;
    indices[nextIndex++] = c;
    indices[nextIndex++] = b;
    indices[nextIndex++] = d;
    indices[nextIndex++] = c;
  };
  for (let row = 0; row < size - 1; row++) {
    for (let column = 0; column < size - 1; column++) {
      const corner = row * size + column;
      addQuad(corner, corner + 1, corner + size, corner + size + 1);
    }
  }

  // Each edge lists its surface vertices from left to right, seen from outside the block.
  const last = size - 1;
  const edges = [
    { normal: [0, 0, 1], vertexAt: (i: number) => i },
    { normal: [1, 0, 0], vertexAt: (i: number) => i * size + last },
    { normal: [0, 0, -1], vertexAt: (i: number) => last * size + (last - i) },
    { normal: [-1, 0, 0], vertexAt: (i: number) => (last - i) * size },
  ];
  edges.forEach((edge, edgeIndex) => {
    const top = surfaceCount + edgeIndex * 2 * size;
    const bottom = top + size;
    for (let i = 0; i < size; i++) {
      const source = edge.vertexAt(i) * 3;
      const [x, y, z] = positions.subarray(source, source + 3);
      positions.set([x, y, z], (top + i) * 3);
      positions.set([x, -BLOCK_DEPTH, z], (bottom + i) * 3);
      befores[(top + i) * 3] = befores[source];
      befores[(bottom + i) * 3] = -BLOCK_DEPTH;
      normals.set(edge.normal, (top + i) * 3);
      normals.set(edge.normal, (bottom + i) * 3);
      sides[top + i] = 1;
      sides[bottom + i] = 1;
      if (i < last) addQuad(bottom + i, bottom + i + 1, top + i, top + i + 1);
    }
  });

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new BufferAttribute(normals, 3));
  geometry.setAttribute('side', new BufferAttribute(sides, 1));
  geometry.setAttribute('before', new BufferAttribute(befores, 3));
  geometry.setIndex(new BufferAttribute(indices, 1));
  return geometry;
}

function placeColumn(column: number, size: number): number {
  return (column / (size - 1)) * BLOCK_SIZE - HALF_BLOCK;
}

function placeRow(row: number, size: number): number {
  return HALF_BLOCK - (row / (size - 1)) * BLOCK_SIZE;
}

/** The rise per world unit between the neighbours of a vertex, `stride` cells apart. */
function findRise(
  heights: Float32Array,
  size: number,
  vertex: number,
  line: number,
  stride: number,
): number {
  const back = line > 0 ? 1 : 0;
  const ahead = line < size - 1 ? 1 : 0;
  const rise = heights[vertex + ahead * stride] - heights[vertex - back * stride];
  return (rise * (size - 1)) / ((back + ahead) * BLOCK_SIZE);
}

/** The same normals as `HeightField.normalAt`, without looking up every position. */
function writeNormals(heights: Float32Array, size: number, normals: Float32Array): void {
  for (let row = 0; row < size; row++) {
    for (let column = 0; column < size; column++) {
      const vertex = row * size + column;
      const x = -findRise(heights, size, vertex, column, 1);
      // Rows run along negative z, so the two minus signs cancel.
      const z = findRise(heights, size, vertex, row, size);
      const length = Math.sqrt(x * x + 1 + z * z);
      normals[vertex * 3] = x / length;
      normals[vertex * 3 + 1] = 1 / length;
      normals[vertex * 3 + 2] = z / length;
    }
  }
}

/** The earlier ground at every vertex of the new one: its height, and its slope along x and z. */
function writeBefores(before: HeightField, size: number, befores: Float32Array): void {
  const heights = new Float32Array(size * size);
  for (let row = 0; row < size; row++) {
    const z = placeRow(row, size);
    for (let column = 0; column < size; column++) {
      heights[row * size + column] = before.heightAt(placeColumn(column, size), z);
    }
  }
  heights.forEach((height, vertex) => {
    befores[vertex * 3] = height;
    befores[vertex * 3 + 1] = findRise(heights, size, vertex, vertex % size, 1);
    befores[vertex * 3 + 2] = -findRise(heights, size, vertex, Math.floor(vertex / size), size);
  });
}
