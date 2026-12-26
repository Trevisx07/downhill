// Frame rate and memory.
import {
  FORMULA_LEVELS,
  REAL_LEVELS,
  board,
  button,
  expect,
  openLevels,
  startRace,
  waitForSteps,
} from './harness.mjs';

export async function checkLeaks(page, levels, { warmUp, rounds }) {
  const devtools = await page.context().newCDPSession(page);
  await devtools.send('Performance.enable');
  await openLevels(page);
  const measure = async () => {
    await devtools.send('HeapProfiler.collectGarbage');
    const { metrics } = await devtools.send('Performance.getMetrics');
    const read = (name) => metrics.find((metric) => metric.name === name).value;
    return {
      heap: read('JSHeapUsedSize') / 2 ** 20,
      nodes: read('Nodes'),
      listeners: read('JSEventListeners'),
    };
  };
  const playRounds = async (count) => {
    for (let round = 0; round < count; round++) {
      await board(page, levels[round % levels.length]).click();
      await page.locator('.briefing-block').waitFor();
      // A mountain that is already built opens at once, so ask for another one.
      const newMountain = button(page, 'New mountain');
      if (await newMountain.isVisible()) await newMountain.click();
      await button(page, 'Start').click();
      await page.locator('.skip').click();
      await waitForSteps(page, 40);
      await page.keyboard.press('r');
      await page.locator('.skip').click();
      await waitForSteps(page, 20);
      await page.getByRole('button', { name: 'End race' }).first().click();
      await page.locator('.result').getByRole('button', { name: 'All levels' }).click();
      await page.locator('.board').first().waitFor();
    }
    await page.waitForTimeout(500);
    return measure();
  };
  const before = await playRounds(warmUp);
  const after = await playRounds(rounds);
  const show = ({ heap, nodes, listeners }) =>
    `${heap.toFixed(1)} MB, ${nodes} nodes, ${listeners} listeners`;
  console.log(
    `      after ${warmUp} levels: ${show(before)}. After ${warmUp + rounds}: ${show(after)}`,
  );
  expect(after.listeners <= before.listeners, 'Listeners should not pile up');
  expect(after.nodes <= before.nodes * 1.1, 'Page nodes should not pile up');
  expect(after.heap < before.heap + 3, 'Memory should not pile up');
}

export async function checkFrameRate(page) {
  const card = await page.evaluate(() => {
    const context = document.createElement('canvas').getContext('webgl2');
    const names = context.getExtension('WEBGL_debug_renderer_info');
    return context.getParameter(names.UNMASKED_RENDERER_WEBGL);
  });
  console.log(`      ${card}`);
  await openLevels(page);
  for (const level of [...FORMULA_LEVELS, ...REAL_LEVELS]) {
    await startRace(page, level);
    await page.waitForTimeout(1000);
    const hasPanel = (await page.locator('.network[open]').count()) === 1;
    expect(hasPanel === REAL_LEVELS.includes(level), 'Only real levels show the network');
    const times = await page.evaluate(
      () =>
        new Promise((resolve) => {
          const frames = [];
          const step = (time) => {
            frames.push(time);
            if (frames.length > 240) resolve(frames);
            else requestAnimationFrame(step);
          };
          requestAnimationFrame(step);
        }),
    );
    const gaps = times.slice(1).map((time, i) => time - times[i]);
    gaps.sort((a, b) => a - b);
    const rate = (1000 * gaps.length) / (times.at(-1) - times[0]);
    const slow = gaps[Math.floor(0.99 * gaps.length)];
    const stats = (await page.locator('.stats').innerText()).split('\n').slice(2).join(', ');
    console.log(
      `      ${level}: ${rate.toFixed(1)} fps, 99% of frames under ${slow.toFixed(1)} ms, ${stats}`,
    );
    expect(rate > 58, `${level} should hold 60 fps`);
    await page.keyboard.press('Escape');
    await page.locator('.board').first().waitFor();
  }
}
