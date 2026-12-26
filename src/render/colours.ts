import { Color } from 'three/webgpu';
import type { Palette } from '../styles/palette';

export interface SceneColours {
  readonly slate: Color;
  readonly magma: Color;
  readonly gold: Color;
  readonly teal: Color;
  readonly snow: Color;
}

export function createSceneColours({ slate, magma, gold, teal, snow }: Palette): SceneColours {
  return {
    slate: new Color(slate),
    magma: new Color(magma),
    gold: new Color(gold),
    teal: new Color(teal),
    snow: new Color(snow),
  };
}
