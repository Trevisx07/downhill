// What happens when a part of the browser fails, is slow or is set up in another way.
import {
  FORMULA_LEVELS,
  LOW_PHONE,
  REAL_LEVELS,
  announcer,
  board,
  button,
  checkAccessibility,
  expect,
  focusedText,
  openBriefing,
  openLevels,
  readStep,
  startRace,
  waitForSteps,
} from './harness.mjs';

const notice = (page, words) => page.locator('dialog.notice[open]', { hasText: words });

/** The graphics card resets in the middle of a race. */
export async function loseGraphics(page) {
  await openLevels(page);
  await startRace(page, FORMULA_LEVELS[0]);
  await waitForSteps(page, 10);
  await page.evaluate(() => {
    const context = document.querySelector('#scene').getContext('webgl2');
    context.getExtension('WEBGL_lose_context').loseContext();
  });
  await notice(page, 'The view stopped').waitFor();
  expect((await focusedText(page)) === 'Reload', 'Reload should have the focus');
  await checkAccessibility(page, 'lost graphics');
  for (const key of ['Escape', 'Escape', 'Escape', 'r']) await page.keyboard.press(key);
  await page.waitForTimeout(100);
  expect(await notice(page, 'The view stopped').isVisible(), 'The notice should stay');
  await button(page, 'Reload').click();
  await button(page, 'Play').waitFor();
}

/** Stops the code of the 3D view from arriving, as a lost connection would. */
export async function loseSceneCode(page) {
  await page.route('**/race-scene*', (route) => route.abort());
  await page.reload();
  await notice(page, 'The map could not open').waitFor();
  await checkAccessibility(page, 'no 3D view');
  await page.unroute('**/race-scene*');
  await button(page, 'Reload').click();
  await button(page, 'Play').waitFor();
  await page.locator('.loading').waitFor({ state: 'detached' });
}

/** Without its fonts the game looks plainer, and nothing else changes. */
export async function loseFonts(page) {
  await page.route(/\.woff2?/, (route) => route.abort());
  await page.reload();
  await page.locator('.loading').waitFor({ state: 'detached' });
  await openLevels(page);
  await startRace(page, FORMULA_LEVELS[0]);
  await waitForSteps(page, 10);
}

/** Phones close a dialog with their back gesture, without any key press. */
export async function closePauseByGesture(page) {
  await openLevels(page);
  await startRace(page, FORMULA_LEVELS[1]);
  await waitForSteps(page, 10);
  await page.keyboard.press('Space');
  await page.locator('.pause[open]').waitFor();
  const step = await readStep(page);
  await page.evaluate(() => document.querySelector('.pause').close());
  await waitForSteps(page, step + 10);
}

/** Holds the 3D code back. The menus work, and the race waits for its map. */
export async function waitForSceneCode(page) {
  let arrive;
  const arrival = new Promise((resolve) => {
    arrive = resolve;
  });
  await page.route('**/race-scene*', async (route) => {
    await arrival;
    await route.continue();
  });
  await page.reload({ waitUntil: 'commit' });
  await page.locator('.loading').waitFor();
  await checkAccessibility(page, 'title without a map');
  await openLevels(page);
  await openBriefing(page, REAL_LEVELS[0]);
  await button(page, 'Start').click();
  await page.locator('.skip').click();
  await page.keyboard.press('r');
  await page.waitForTimeout(500);
  expect((await readStep(page)) === 0, 'The race should wait for the map');
  arrive();
  await page.locator('.loading').waitFor({ state: 'detached' });
  await waitForSteps(page, 20);
}

/** The browser refuses to start any worker. */
export function refuseWorkers() {
  window.Worker = class {
    constructor() {
      throw new Error('refused');
    }
  };
}

export async function playWithoutWorkers(page) {
  await openLevels(page);
  await board(page, REAL_LEVELS[0]).click();
  await button(page, 'Try again').click();
  await button(page, 'Try again').waitFor();
  await page.keyboard.press('Escape');
  await startRace(page, FORMULA_LEVELS[0]);
  await waitForSteps(page, 20);
}

/** Looks at the short moments of a race: the countdown and the finish. */
export async function checkMoments(page) {
  await openLevels(page);
  for (const [name, viewport] of [
    ['desktop', page.viewportSize()],
    ['phone on its side', LOW_PHONE],
  ]) {
    await page.setViewportSize(viewport);
    await checkAccessibility(page, `levels, ${name}`);
    await openBriefing(page, FORMULA_LEVELS[0]);
    await checkAccessibility(page, `briefing, ${name}`);
    await button(page, 'Start').click();
    await page.locator('.aim').waitFor();
    // The checks take a moment, so the race holds its breath meanwhile.
    await page.locator('.banner-text', { hasText: '3' }).waitFor();
    await checkAccessibility(page, `countdown, ${name}`);
    await waitForSteps(page, 5);
    await checkAccessibility(page, `race, ${name}`);
    await page.locator('#learningRate').fill('0.6');
    await page.locator('.banner-text[data-kind]', { hasText: /valley|first/i }).waitFor();
    await checkAccessibility(page, `finish, ${name}`);
    await page.locator('.result h1').waitFor();
    await checkAccessibility(page, `result, ${name}`);
    await button(page, 'All levels').click();
  }
}

/** A window at 200% zoom has half the room. Everything has to stay within reach. */
export async function checkZoom(page) {
  const checkReach = async (screen) => {
    await page.waitForTimeout(400);
    const lost = await page.evaluate(async () => {
      const names = [];
      for (const control of document.querySelectorAll('.interface button, .interface input')) {
        if (!control.checkVisibility()) continue;
        control.scrollIntoView({ block: 'nearest' });
        const { left, right, top, bottom } = control.getBoundingClientRect();
        const isInside =
          left >= -1 && right <= innerWidth + 1 && top >= -1 && bottom <= innerHeight + 1;
        if (!isInside) names.push(control.textContent || control.id);
      }
      return names;
    });
    expect(lost.length === 0, `Out of reach at 200% zoom on ${screen}: ${lost.join(', ')}`);
  };
  await checkReach('title');
  await openLevels(page);
  await checkReach('levels');
  await openBriefing(page, REAL_LEVELS[0]);
  await checkReach('briefing');
  await button(page, 'Start').click();
  await page.locator('.skip').click();
  await checkReach('race');
  await page.keyboard.press('Space');
  await page.locator('.pause[open]').waitFor();
  await checkReach('pause');
  await button(page, 'End race').last().click();
  await page.locator('.result h1').waitFor();
  await checkReach('result');
}

/** Counts how loud the page is, without needing speakers. */
export function listenToSounds() {
  const { connect } = AudioNode.prototype;
  AudioNode.prototype.connect = function (target, ...rest) {
    if (target instanceof AudioDestinationNode) {
      window.meter = new AnalyserNode(target.context, { fftSize: 2048 });
      connect.call(this, window.meter);
    }
    return connect.call(this, target, ...rest);
  };
}

const readLoudness = (page) =>
  page.evaluate(() => {
    if (!window.meter) return 0;
    const samples = new Float32Array(window.meter.fftSize);
    window.meter.getFloatTimeDomainData(samples);
    return Math.max(...samples.map(Math.abs));
  });

export async function checkSound(page) {
  expect((await page.locator('.sound-switch').innerText()).includes('off'), 'Sound starts off');
  await openLevels(page);
  await startRace(page, FORMULA_LEVELS[1]);
  await waitForSteps(page, 20);
  expect(await page.evaluate(() => !window.meter), 'Without sound there is no audio at all');
  await page.keyboard.press('m');
  await page.locator('#learningRate').fill('0.5');
  await page.waitForFunction(() => window.meter?.context.state === 'running');
  let loudest = 0;
  for (let i = 0; i < 20; i++) {
    loudest = Math.max(loudest, await readLoudness(page));
    await page.waitForTimeout(50);
  }
  console.log(`      a rolling ball peaks at ${loudest.toFixed(3)} of full volume`);
  expect(loudest > 0.002, 'A rolling ball should be heard');
  expect(loudest < 0.35, 'It should stay quiet');
  await page.keyboard.press('Space');
  await page.locator('.pause[open]').waitFor();
  await page.waitForTimeout(700);
  expect((await readLoudness(page)) < 0.001, 'A pause should be silent');
  await page.reload();
  await page.locator('.sound-switch', { hasText: 'on' }).waitFor();
  await page.locator('.sound-switch').click();
  await page.locator('.sound-switch', { hasText: 'off' }).waitFor();
  expect((await announcer(page).innerText()) === '', 'The button speaks for itself');
}
