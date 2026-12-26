// Browsers that block or damage the saved progress.
import { FORMULA_LEVELS, openLevels, startRace, waitForSteps } from './harness.mjs';

export const blockStorage = () => {
  Object.defineProperty(window, 'localStorage', {
    get: () => {
      throw new Error('blocked');
    },
  });
};
export const damageStorage = () => {
  localStorage.setItem('downhill', '{"version":2,"best":{"himmelblau":{"steps":"x"');
};
export async function playAnyway(page) {
  await openLevels(page);
  await startRace(page, FORMULA_LEVELS[0]);
  await waitForSteps(page, 10);
}
