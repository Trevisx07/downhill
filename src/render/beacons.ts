import {
  InstancedMesh,
  LatheGeometry,
  Matrix4,
  MeshBasicNodeMaterial,
  Vector2,
} from 'three/webgpu';
import { positionGeometry, smoothstep, uniform } from 'three/tsl';
import type { Point } from '../core/surfaces/surface';
import type { SceneColours } from './colours';
import type { HeightField } from './height-field';

const MOST_BEACONS = 16;
const POST_RADIUS = 0.011;
const POST_HEIGHT = 0.9;
const GEM_RADIUS = 0.07;
const GEM_HEIGHT = 0.2;

/** A thin post with a small gem on top at every known minimum. */
export class Beacons {
  readonly mesh: InstancedMesh<LatheGeometry, MeshBasicNodeMaterial>;
  readonly #matrix = new Matrix4();

  constructor(colours: SceneColours) {
    const outline = [
      new Vector2(POST_RADIUS, 0),
      new Vector2(POST_RADIUS, POST_HEIGHT),
      new Vector2(GEM_RADIUS, POST_HEIGHT + GEM_HEIGHT / 2),
      new Vector2(0, POST_HEIGHT + GEM_HEIGHT),
    ];
    const material = new MeshBasicNodeMaterial({ transparent: true });
    material.colorNode = uniform(colours.snow);
    material.opacityNode = smoothstep(0, POST_HEIGHT, positionGeometry.y).mul(0.75).add(0.15);
    this.mesh = new InstancedMesh(new LatheGeometry(outline, 4), material, MOST_BEACONS);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
  }

  show(minima: readonly Point[], field: HeightField): void {
    this.mesh.count = Math.min(minima.length, MOST_BEACONS);
    for (let i = 0; i < this.mesh.count; i++) {
      const x = field.toWorldX(minima[i].x);
      const z = field.toWorldZ(minima[i].y);
      this.mesh.setMatrixAt(i, this.#matrix.makeTranslation(x, field.heightAt(x, z), z));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.dispose();
  }
}
