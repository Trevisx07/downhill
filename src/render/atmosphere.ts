import {
  DirectionalLight,
  HemisphereLight,
  type Scene,
  Sprite,
  SpriteNodeMaterial,
} from 'three/webgpu';
import {
  densityFogFactor,
  float,
  fog,
  hash,
  instanceIndex,
  mix,
  screenUV,
  sin,
  smoothstep,
  uniform,
  uv,
  vec3,
} from 'three/tsl';
import type { SceneColours } from './colours';
import { BLOCK_SIZE } from './height-field';

/** Fog at normal distances. A camera further back than this gets thinner fog. */
const FOG_DENSITY = 0.014;
const FOG_DISTANCE = 24;
const SHADOW_MAP_SIZE = 2048;
const SNOW_AREA = 24;
const SNOW_CEILING = 9;
const SNOW_FLOOR = -4;

/** Sky, fog, light and snow. */
export class Atmosphere {
  readonly #snow: Sprite;
  readonly #snowMaterial: SpriteNodeMaterial;
  readonly #sun: DirectionalLight;
  readonly #seconds = uniform(0);
  readonly #fogDensity = uniform(FOG_DENSITY);
  readonly #scene: Scene;

  constructor(scene: Scene, colours: SceneColours) {
    this.#scene = scene;
    const slate = uniform(colours.slate);
    const horizon = slate.mul(1.15);
    scene.backgroundNode = mix(horizon, slate.mul(0.45), smoothstep(0.95, 0.05, screenUV.y));
    scene.fogNode = fog(slate, densityFogFactor(this.#fogDensity));

    // Map makers light their hills from the top left, so ridges read as ridges.
    this.#sun = new DirectionalLight(colours.snow.clone().lerp(colours.gold, 0.12), 2.1);
    this.#sun.position.set(-7, 8.5, -3.5);
    configureShadow(this.#sun);
    const fill = new HemisphereLight(
      colours.snow.clone().lerp(colours.magma, 0.12),
      colours.slate.clone().lerp(colours.snow, 0.42),
      1.9,
    );

    this.#snowMaterial = createSnowMaterial(colours, this.#seconds);
    this.#snow = new Sprite(this.#snowMaterial);
    this.#snow.frustumCulled = false;
    this.#snow.renderOrder = 1;
    scene.add(this.#sun, fill, this.#snow);
  }

  setSnowflakes(count: number): void {
    this.#snow.count = count;
  }

  update(elapsedSeconds: number): void {
    this.#seconds.value += elapsedSeconds;
  }

  /** Keeps the block clear when a small free space pushes the camera far away. */
  setViewDistance(distance: number): void {
    this.#fogDensity.value = FOG_DENSITY * Math.min(1, FOG_DISTANCE / distance);
  }

  /** The ground never moves during a level, so its shadow is drawn once and kept. */
  refreshShadow(): void {
    this.#sun.shadow.needsUpdate = true;
  }

  dispose(): void {
    this.#scene.backgroundNode = null;
    this.#scene.fogNode = null;
    this.#snowMaterial.dispose();
    this.#sun.dispose();
  }
}

function configureShadow(light: DirectionalLight): void {
  const reach = BLOCK_SIZE * 0.78;
  light.castShadow = true;
  const { shadow } = light;
  shadow.camera.left = -reach;
  shadow.camera.right = reach;
  shadow.camera.top = reach;
  shadow.camera.bottom = -reach;
  shadow.camera.near = 1;
  shadow.camera.far = 24;
  shadow.mapSize.set(SHADOW_MAP_SIZE, SHADOW_MAP_SIZE);
  shadow.radius = 5;
  shadow.normalBias = 0.04;
  shadow.autoUpdate = false;
}

function createSnowMaterial(
  colours: SceneColours,
  seconds: ReturnType<typeof uniform<'float', number>>,
): SpriteNodeMaterial {
  const random = (offset: number) => hash(instanceIndex.add(offset));
  const speed = random(3000).mul(0.12).add(0.1);
  const height = SNOW_CEILING - SNOW_FLOOR;
  const fallen = random(1000).add(seconds.mul(speed).div(height)).fract();
  const sway = sin(seconds.mul(0.4).add(random(4000).mul(6.3))).mul(0.3);

  const material = new SpriteNodeMaterial({ depthWrite: false, fog: false });
  material.positionNode = vec3(
    random(0).sub(0.5).mul(SNOW_AREA).add(sway),
    float(SNOW_CEILING).sub(fallen.mul(height)),
    random(2000).sub(0.5).mul(SNOW_AREA),
  );
  material.scaleNode = random(5000).mul(0.03).add(0.025);
  material.colorNode = uniform(colours.snow);
  const softEdge = smoothstep(0.5, 0.1, uv().sub(0.5).length());
  const softLife = smoothstep(0, 0.1, fallen).mul(smoothstep(1, 0.85, fallen));
  material.opacityNode = softEdge.mul(softLife).mul(0.45);
  return material;
}
