// The levels whose ground is a formula, from the title to the result.
import {
  DESKTOP,
  FORMULA_LEVELS,
  LOW_PHONE,
  PHONE,
  announcer,
  checkAccessibility,
  expect,
  focusedText,
  moveSlider,
  openLevels,
  readStep,
  startRace,
  waitForSteps,
} from './harness.mjs';

export async function playByKeyboard(page) {
  const press = (key) => page.keyboard.press(key);
  await checkAccessibility(page, 'title');
  expect((await focusedText(page)) === 'Play', 'Play should have the focus');
  await press('Enter');
  await page.locator('.board').first().waitFor();
  await checkAccessibility(page, 'levels');
  expect(
    (await focusedText(page)).includes(FORMULA_LEVELS[0]),
    'The first board should have the focus',
  );
  await press('Enter');
  await page.locator('.briefing').waitFor({ state: 'attached' });
  await checkAccessibility(page, 'briefing');
  await press('Escape');
  await page.locator('.board').first().waitFor();
  await press('Enter');
  await page.waitForFunction(() => document.activeElement?.textContent === 'Start');
  await press('Enter');
  await page.waitForFunction(() => document.activeElement?.textContent === 'Skip');
  await press('Enter');
  await page.waitForFunction(() => document.activeElement?.id === 'learningRate');
  expect((await announcer(page).innerText()).includes('started'), 'The start should be announced');
  const before = await page.locator('#learningRate').inputValue();
  for (let i = 0; i < 8; i++) await press('q');
  // The slider follows on the next frame.
  await page.waitForFunction(
    (start) => Number(document.querySelector('#learningRate').value) > Number(start),
    before,
  );
  await press('w');
  await press('s');
  await press('e');
  await press('d');
  await press('c');
  await press('c');
  await press('Space');
  await page.locator('dialog[open]').waitFor();
  expect((await focusedText(page)) === 'Resume', 'Resume should have the focus');
  await checkAccessibility(page, 'pause');
  await press('Enter');
  await page.locator('.result h1').waitFor();
  expect((await focusedText(page)) === 'First to the valley', 'The result should have the focus');
  expect(
    (await announcer(page).innerText()).includes('reached the valley'),
    'The finish should be announced',
  );
  await checkAccessibility(page, 'result');
  await press('Tab');
  await press('Tab');
  expect((await focusedText(page)) !== '', 'Tab should reach the buttons');
  await press('r');
  await page.locator('.skip').waitFor();
}

export async function playLongBend(page) {
  await openLevels(page);
  await startRace(page, FORMULA_LEVELS[1]);
  await moveSlider(page, 'learningRate', 0.63);
  await moveSlider(page, 'momentum', 0.95);
  await moveSlider(page, 'batchSize', 8);
  await checkAccessibility(page, 'race');
  await page.locator('.result h1').waitFor();
  expect((await page.locator('.result h1').innerText()) === 'First to the valley', 'It should win');
  expect((await page.locator('.medals [data-won="true"]').count()) === 3, 'It should win 3 medals');
  await page.getByRole('button', { name: 'Next level' }).click();
  await page.locator('.briefing h1', { hasText: FORMULA_LEVELS[2] }).waitFor();
}

export async function playEggCrate(page) {
  await openLevels(page);
  await checkAccessibility(page, 'levels on a phone');
  await startRace(page, FORMULA_LEVELS[2]);
  await page.locator('.hint', { hasText: 'local dip' }).waitFor();
  await checkAccessibility(page, 'race with a hint on a phone');
  await page.locator('.hint button').click();
  await page.locator('.result h1', { hasText: 'Stuck in a dip' }).waitFor();
  await checkAccessibility(page, 'result on a phone');
}

export async function checkInterruptions(page) {
  await openLevels(page);
  await startRace(page, FORMULA_LEVELS[1]);
  await waitForSteps(page, 30);

  await page.keyboard.press('Space');
  await page.locator('dialog[open]').waitFor();
  const paused = await readStep(page);
  await page.waitForTimeout(600);
  expect((await readStep(page)) === paused, 'A pause should stop the race');
  await page.keyboard.press('Space');
  await waitForSteps(page, paused + 20);

  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForTimeout(800);
  await page.evaluate(() => {
    delete document.hidden;
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.locator('dialog[open]').waitFor();
  const away = await readStep(page);
  await page.getByRole('button', { name: 'Resume' }).click();
  await waitForSteps(page, away + 1);
  expect((await readStep(page)) < away + 40, 'Time away should not be replayed');

  const canvas = page.locator('#scene');
  for (const viewport of [PHONE, LOW_PHONE, DESKTOP]) {
    await page.setViewportSize(viewport);
    await page.waitForTimeout(200);
    const { width, height } = await canvas.boundingBox();
    expect(width === viewport.width && height === viewport.height, 'The map should fill the page');
  }

  await page.keyboard.press('r');
  await page.locator('.banner-text', { hasText: '3' }).waitFor();
  expect((await readStep(page)) === 0, 'A restart should begin at step 0');

  await page.keyboard.press('Escape');
  await startRace(page, FORMULA_LEVELS[0]);
  await page.locator('.race h1', { hasText: FORMULA_LEVELS[0] }).waitFor({ state: 'attached' });
  await waitForSteps(page, 20);
  expect((await page.locator('.interface > main').count()) === 1, 'Only one screen may be open');

  // Typing in a field must not steer the race.
  const rate = await page.locator('#learningRate').inputValue();
  await page.evaluate(() => {
    const field = document.createElement('input');
    document.body.append(field);
    field.focus();
  });
  await page.keyboard.type('qwe r');
  expect((await page.locator('#learningRate').inputValue()) === rate, 'Typing should be ignored');
  expect((await readStep(page)) > 0, 'Typing should not restart the race');
}

/** Falls off the map, and checks that this is explained and announced. */
export async function checkEscape(page) {
  await openLevels(page);
  await startRace(page, FORMULA_LEVELS[1]);
  await moveSlider(page, 'learningRate', 1);
  await page.locator('.grip', { hasText: 'Off the map' }).waitFor();
  await page.locator('.result h1', { hasText: 'Off the map' }).waitFor();
  expect(
    (await announcer(page).innerText()).includes('slid off'),
    'The escape should be announced',
  );
}
