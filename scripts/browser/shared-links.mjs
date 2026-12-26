// Sharing a run, opening it in a fresh profile, and links that are broken on purpose.
import {
  REAL_LEVELS,
  button,
  checkAccessibility,
  endRace,
  expect,
  home,
  openLevels,
  resultHeading,
  startRace,
  waitForSteps,
} from './harness.mjs';

import { playWell } from './real-levels.mjs';

/** Keeps what the game copies, because all scenarios would share the real clipboard. */
export function catchCopies() {
  Object.defineProperty(navigator, 'clipboard', {
    value: {
      writeText: (text) => {
        window.copied = text;
        return Promise.resolve();
      },
    },
  });
}

export function blockCopies() {
  Object.defineProperty(navigator, 'clipboard', { value: undefined });
}

const readPlayer = (page) =>
  page.locator('.final-order [data-racer="player"] .racer-status').innerText();

/** Plays a run and returns its links, with the result they have to repeat. */
export async function shareRun(page) {
  await openLevels(page);
  await startRace(page, REAL_LEVELS[1]);
  await playWell(page);
  const copy = async (name) => {
    await button(page, name).click();
    await page.getByText('copied', { exact: false }).waitFor();
    return page.evaluate(() => window.copied);
  };
  const run = await copy('Copy my run');
  const challenge = await copy('Copy challenge link');
  expect(run.startsWith(`${home}#run=`), 'The link should hold the page and the run only');
  console.log(`      a run link has ${run.length} characters, a challenge ${challenge.length}`);
  expect(run.length < 2000, 'A run link should be short');
  return {
    run: new URL(run).hash,
    challenge: new URL(challenge).hash,
    player: await readPlayer(page),
  };
}

export async function openRun(page, { player }) {
  await button(page, 'Watch').waitFor();
  await checkAccessibility(page, 'shared run');
  await button(page, 'Watch').click();
  await page.locator('.skip').click();
  await waitForSteps(page, 20);
  expect(await page.locator('#learningRate').isDisabled(), 'A replay cannot be steered');
  await checkAccessibility(page, 'replay');
  await resultHeading(page).waitFor();
  expect((await readPlayer(page)) === player, 'The replay should end like the original');
  await checkAccessibility(page, 'replay result');

  await button(page, 'Race it').click();
  await page.locator('.skip').click();
  await waitForSteps(page, 20);
  expect((await page.locator('.standings li').count()) === 5, 'The run should race as a ghost');
  await checkAccessibility(page, 'race against a run');
  await playWell(page);
  const rival = page.locator('.final-order [data-racer="rival"] .racer-status');
  expect((await rival.innerText()) === player, 'The ghost should end like the original');
}

export async function openChallenge(page) {
  await button(page, 'Start').click();
  await page.locator('.skip').click();
  await waitForSteps(page, 10);
  expect(new URL(page.url()).hash !== '', 'The link should stay in the address');
  await endRace(page);
  await button(page, 'Copy challenge link').click();
  const field = page.locator('.share-link');
  await field.waitFor();
  expect(
    (await field.inputValue()) === page.url().replace(/\?[^#]*/, ''),
    'A retry keeps the seed',
  );
  await checkAccessibility(page, 'link to copy by hand');
}

export async function openBadLinks(page, links) {
  for (const link of links) {
    await page.evaluate((hash) => {
      location.hash = '';
      location.hash = hash;
    }, link);
    await page.locator('.briefing h1', { hasText: 'link' }).waitFor();
    expect((await page.locator('.interface img').count()) === 0, 'A link may never become HTML');
    await checkAccessibility(page, 'bad link');
    await button(page, 'All levels').click();
    await page.locator('.board').first().waitFor();
    expect(new URL(page.url()).hash === '', 'A bad link should leave the address');
  }
}
