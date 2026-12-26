// The levels on real networks: building them, playing them and what can go wrong.
import {
  REAL_LEVELS,
  board,
  button,
  checkAccessibility,
  endRace,
  expect,
  moveSlider,
  openBriefing,
  openLevels,
  resultHeading,
  waitForSteps,
} from './harness.mjs';

const waitForBuild = (page, percent) =>
  page.waitForFunction(
    (least) => Number(document.querySelector('.build-bar')?.getAttribute('aria-valuenow')) >= least,
    percent,
  );

/** A plan anyone could follow: hurry with momentum, then steady the ball to settle. */
export async function playWell(page) {
  await moveSlider(page, 'learningRate', 0.5);
  await moveSlider(page, 'momentum', 0.9);
  await moveSlider(page, 'batchSize', 6);
  await page.waitForFunction(
    () =>
      document.querySelector('.result h1') ||
      Number(document.querySelector('.loss')?.textContent.match(/[\d.]+/)?.[0]) < 0.2,
  );
  if (await page.locator('#learningRate').isVisible()) {
    await moveSlider(page, 'momentum', 0.8);
    await moveSlider(page, 'batchSize', 8);
  }
  await resultHeading(page).waitFor();
}

/** Plays a level to the end, with a look at every screen on the way. */
export async function playRealLevel(page, level) {
  await openLevels(page);
  await board(page, level).click();
  await page.locator('.build-block').waitFor();
  await checkAccessibility(page, `${level} build`);
  await button(page, 'Start').waitFor();
  await checkAccessibility(page, `${level} briefing`);
  await button(page, 'Start').click();
  await page.locator('.skip').click();
  const picture = () =>
    page.evaluate(() => document.querySelector('.network-canvas').toDataURL().length);
  const before = await picture();
  await page.getByText('What am I looking at?').click();
  await page.getByText('337 weights').waitFor();
  await checkAccessibility(page, `${level} race`);
  await playWell(page);
  expect(
    (await page.locator('.medals [data-won="true"]').count()) > 0,
    `A good plan should reach the valley of ${level}`,
  );
  expect(before > 0, 'The network should be drawn');
  await checkAccessibility(page, `${level} result`);
}

/** Leaves a build halfway, then changes its mind quickly. Only the last choice may open. */
export async function interruptBuilds(page) {
  await openLevels(page);
  await board(page, REAL_LEVELS[0]).click();
  await waitForBuild(page, 25);
  await button(page, 'Cancel').click();
  await page.locator('.board').first().waitFor();
  await page.waitForTimeout(1500);
  expect((await page.locator('.briefing').count()) === 0, 'A cancelled build should not open');
  for (const level of [...REAL_LEVELS, ...REAL_LEVELS]) {
    await board(page, level).click();
    await page.locator('.build-block h1', { hasText: level }).waitFor();
    await page.keyboard.press('Escape');
    await page.locator('.board').first().waitFor();
  }
  await openBriefing(page, REAL_LEVELS[1]);
  const title = page.locator('.briefing h1');
  expect((await title.innerText()) === REAL_LEVELS[1], 'The last choice should open');
  await page.waitForTimeout(1000);
  expect((await title.innerText()) === REAL_LEVELS[1], 'Nothing older may replace it');
  await button(page, 'New mountain').click();
  await page.locator('.build-block').waitFor();
  await button(page, 'Start').waitFor();
}

/** Makes the first worker crash as soon as it gets work. */
export function breakFirstWorker() {
  const RealWorker = window.Worker;
  let isFirst = true;
  window.Worker = class extends RealWorker {
    #isBroken = isFirst;

    postMessage(...message) {
      isFirst = false;
      if (this.#isBroken) setTimeout(() => this.dispatchEvent(new ErrorEvent('error')), 50);
      else super.postMessage(...message);
    }
  };
}

export async function recoverFromCrash(page) {
  await openLevels(page);
  await board(page, REAL_LEVELS[1]).click();
  await button(page, 'Try again').waitFor();
  await checkAccessibility(page, 'failed build');
  await button(page, 'Try again').click();
  await button(page, 'Start').waitFor();
}

/** On a phone, with less motion, and with the network panel opened by hand. */
export async function playOnPhone(page) {
  await openLevels(page);
  await board(page, REAL_LEVELS[0]).click();
  await page.locator('.build-block').waitFor();
  await checkAccessibility(page, 'build on a phone');
  await button(page, 'Start').click();
  await page.locator('.skip').click();
  expect((await page.locator('.network[open]').count()) === 0, 'The panel should start closed');
  await page.getByText('What the network sees').click();
  await page.locator('.accuracy', { hasText: '%' }).waitFor();
  await checkAccessibility(page, 'race with the network on a phone');
  await waitForSteps(page, 60);
  await endRace(page);
}
