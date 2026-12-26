import { levels } from '../../src/core/race/levels';
import { HeightField } from '../../src/render/height-field';
import { sampleHeightGrid } from '../../src/render/height-grid';
import { createLevelTerrain } from '../../src/render/level-terrain';

/** A uniform slope, so expected heights and distances are easy to work out. */
export function createSlope(risePerUnit: number): HeightField {
  const domain = { xMin: -5, xMax: 5, yMin: -5, yMax: 5 };
  return new HeightField({
    grid: sampleHeightGrid(65, domain, (x) => (x + 5) * risePerUnit),
    peakHeight: 1,
  });
}

export const levelFields = levels.map((level) => ({
  name: level.name,
  level,
  field: new HeightField(createLevelTerrain(level)),
}));
