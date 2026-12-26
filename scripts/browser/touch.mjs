// Sizes of everything that can be tapped, and pages that are wider than the phone.
import {
  FORMULA_LEVELS,
  LOW_PHONE,
  PHONE,
  REAL_LEVELS,
  board,
  button,
  endRace,
  expect,
  openLevels,
} from './harness.mjs';

export async function checkTouchTargets(page) {
  const measure = async (screen) => {
    const small = await page.evaluate(() =>
      [
        ...document.querySelectorAll(
          '.interface button, .interface input, .interface .network > summary',
        ),
      ]
        .map((element) => ({
          name: element.textContent || element.id,
          box: element.getBoundingClientRect(),
        }))
        .filter(({ box }) => box.width > 0 && (box.width < 44 || box.height < 44))
        .map(({ name, box }) => `${name} ${box.width}x${box.height}`),
    );
    expect(small.length === 0, `Small touch targets on ${screen}: ${small.join(', ')}`);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(overflow <= 0, `${screen} is ${overflow}px too wide`);
  };
  const settle = () => page.waitForTimeout(400);
  const measureRealLevel = async (name) => {
    await board(page, REAL_LEVELS[0]).click();
    await page.locator('.build-block').waitFor();
    await settle();
    await measure(`build ${name}`);
    await button(page, 'Start').waitFor();
    await settle();
    await measure(`real briefing ${name}`);
    await button(page, 'Start').click();
    await page.locator('.skip').click();
    await page.getByText('What the network sees').click();
    await settle();
    await measure(`real race ${name}`);
    await endRace(page);
    await settle();
    await measure(`real result ${name}`);
  };
  for (const viewport of [PHONE, LOW_PHONE]) {
    await page.setViewportSize(viewport);
    const name = `${viewport.width}x${viewport.height}`;
    await measure(`title ${name}`);
    await openLevels(page);
    await board(page, FORMULA_LEVELS[0]).waitFor();
    await settle();
    await measure(`levels ${name}`);
    await board(page, FORMULA_LEVELS[0]).click();
    await button(page, 'Start').waitFor();
    await settle();
    await measure(`briefing ${name}`);
    await button(page, 'Start').click();
    await page.locator('.skip').click();
    await settle();
    await measure(`race ${name}`);
    await endRace(page);
    await settle();
    await measure(`result ${name}`);
    await button(page, 'All levels').click();
    await measureRealLevel(name);
    await page.reload();
    await page.getByRole('button', { name: 'Play' }).waitFor();
  }
}
