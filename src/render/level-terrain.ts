import { createDisplayHeight } from '../core/display-height';
import type { Ground } from '../core/landscape/mountain';
import type { Level } from '../core/race/levels';
import type { Domain } from '../core/surfaces/surface';
import { type HeightGrid, sampleHeightGrid } from './height-grid';

const GRID_SIZE = 385;

/** How tall the highest point stands, in world units. The block is 10 units wide. */
const PEAK_HEIGHTS: Readonly<Record<string, number>> = {
  rosenbrock: 3,
  himmelblau: 3.2,
  rastrigin: 1.75,
};
const DEFAULT_PEAK_HEIGHT = 2.6;

export interface TerrainShape {
  readonly grid: HeightGrid;
  readonly peakHeight: number;
}

export function createLevelTerrain({ id, surface, heightSoftness }: Level): TerrainShape {
  const heightOf = createDisplayHeight(surface, heightSoftness);
  return {
    grid: sampleHeightGrid(GRID_SIZE, surface.domain, (x, y) => heightOf(surface.value(x, y))),
    peakHeight: PEAK_HEIGHTS[id] ?? DEFAULT_PEAK_HEIGHT,
  };
}

/** The measured ground of a real network. */
export function createNetworkTerrain({ size, heights }: Ground, domain: Domain): TerrainShape {
  return { grid: { size, domain, heights }, peakHeight: DEFAULT_PEAK_HEIGHT };
}

/** Ground without a race on it, where no position means anything yet. */
export function createBareTerrain(ground: Ground | null): TerrainShape {
  const domain = { xMin: -1, xMax: 1, yMin: -1, yMax: 1 };
  return createNetworkTerrain(ground ?? { size: 2, heights: new Float32Array(4) }, domain);
}
