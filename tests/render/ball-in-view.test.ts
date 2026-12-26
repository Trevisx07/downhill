import { PerspectiveCamera } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { levels } from '../../src/core/race/levels';
import { Race } from '../../src/core/race/race';
import { CameraRig, VERTICAL_FIELD_OF_VIEW } from '../../src/render/camera-rig';
import { RacerMotion } from '../../src/render/racer-motion';
import { levelFields } from './test-field';

/** Panel sizes as measured in the browser, plus the space a hint takes at the bottom. */
const layouts = [
  { name: 'desktop', width: 1440, height: 900, left: 328, right: 312, top: 0, bottom: 0, hint: 84 },
  {
    name: 'tall phone',
    width: 390,
    height: 844,
    left: 0,
    right: 0,
    top: 164,
    bottom: 262,
    hint: 96,
  },
  {
    name: 'wide phone',
    width: 844,
    height: 390,
    left: 272,
    right: 216,
    top: 0,
    bottom: 0,
    hint: 88,
  },
];
const BALL_PIXELS = 20;

describe.each(layouts)('on a $name', (layout) => {
  it.each(levels)('no panel or hint covers the ball on $name', (level) => {
    const { width, height, left, right, top, bottom, hint } = layout;
    const found = levelFields.find(({ name }) => name === level.name);
    if (!found) throw new Error(level.name);
    const { field } = found;
    const freeHeight = height - top - bottom;
    const camera = new PerspectiveCamera(VERTICAL_FIELD_OF_VIEW, width / height);
    camera.setViewOffset(width, height, (right - left) / 2, (bottom - top) / 2, width, height);

    let covered = 0;
    let frames = 0;
    for (let seed = 0; seed < 4; seed++) {
      const race = new Race(level, seed);
      // Livelier than the defaults, so that the camera has something to follow.
      const { learningRate } = level.playerSettings;
      race.setPlayerSettings({ learningRate: 2 * learningRate, momentum: 0.9, batchSize: 8 });
      const rig = new CameraRig(false);
      rig.setFreeSpace((width - left - right) / freeHeight, freeHeight / height);
      const motion = new RacerMotion();
      motion.reset(race.player, field);
      rig.start(motion.position, field, false);
      while (!race.isFinished && race.player.status === 'running') {
        race.advance();
        motion.step(race.player, field);
        motion.update(1, 1 / 60, field);
        rig.update(1 / 60, motion.position, motion.movement, field);
        camera.position.copy(rig.position);
        camera.lookAt(rig.target);
        camera.updateMatrixWorld();
        const { x, y } = motion.position.clone().project(camera);
        const pixelX = ((x + 1) / 2) * width;
        const pixelY = ((1 - y) / 2) * height;
        frames++;
        if (
          pixelX < left + BALL_PIXELS ||
          pixelX > width - right - BALL_PIXELS ||
          pixelY < top + BALL_PIXELS ||
          pixelY > height - bottom - hint
        )
          covered++;
      }
    }
    expect(covered / frames).toBe(0);
  });
});
