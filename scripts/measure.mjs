// Measures the numbers in README.md in the installed Chrome. Run with: npm run measure
import {
  REAL_LEVELS,
  button,
  closeAll,
  failures,
  home,
  openBriefing,
  openLevels,
  scenario,
} from './browser/harness.mjs';
import { closePublished, publishedHome } from './browser/published.mjs';

const MAPS_PER_LEVEL = 7;
const median = (times) => times.toSorted((a, b) => a - b)[Math.floor(times.length / 2)];

/** From the press on New mountain to its briefing. The seeds are the same every time. */
async function measureBuilds(page) {
  await openLevels(page);
  for (const level of REAL_LEVELS) {
    await openBriefing(page, level);
    const times = [];
    for (let i = 0; i < MAPS_PER_LEVEL; i++) {
      const start = performance.now();
      await button(page, 'New mountain').click();
      await page.locator('.build-block').waitFor();
      await button(page, 'Start').waitFor();
      times.push(performance.now() - start);
    }
    const slowest = Math.max(...times).toFixed(0);
    console.log(`      ${level}: median ${median(times).toFixed(0)} ms, slowest ${slowest} ms`);
    await page.keyboard.press('Escape');
  }
}

/** Reads every loss of one map in a single thread. */
async function measureGrid(page) {
  const { size, times } = await page.evaluate(async (address) => {
    const load = (path) => import(`${address}src/${path}.ts`);
    const { GRID_SIZE } = await load('core/landscape/loss-grid');
    const { LossPlane } = await load('core/landscape/plane');
    const { buildMountain } = await load('core/landscape/mountain');
    const { gameLevels } = await load('game/levels');
    const { recipe } = gameLevels.find(({ ground }) => ground.kind === 'network').ground;
    const build = buildMountain(recipe, 1);
    let step = build.next();
    while (!step.done) step = build.next();
    const { slice, domain } = step.value;
    const plane = new LossPlane(slice);
    const place = (from, to, i) => from + ((to - from) * i) / (GRID_SIZE - 1);
    const measured = [];
    for (let round = 0; round < 7; round++) {
      const start = performance.now();
      for (let row = 0; row < GRID_SIZE; row++)
        for (let column = 0; column < GRID_SIZE; column++)
          plane.value(
            place(domain.xMin, domain.xMax, column),
            place(domain.yMin, domain.yMax, row),
          );
      measured.push(performance.now() - start);
    }
    return { size: GRID_SIZE, times: measured };
  }, home);
  console.log(`      ${size} by ${size} losses: median ${median(times).toFixed(0)} ms`);
}

// One after another, so that nothing else keeps the processor busy.
await scenario('map builds', measureBuilds, { address: publishedHome });
await scenario('loss grid', measureGrid);
await closePublished();
await closeAll();
if (failures.length > 0) process.exit(1);
