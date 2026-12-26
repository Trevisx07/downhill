// Opens the game in the installed Chrome and holds what every scenario needs.
import { createRequire } from 'node:module';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const axePath = createRequire(import.meta.url).resolve('axe-core/axe.min.js');
export const DESKTOP = { width: 1440, height: 900 };
export const PHONE = { width: 390, height: 844 };
export const LOW_PHONE = { width: 844, height: 390 };
export const FORMULA_LEVELS = ['Four Valleys', 'The Long Bend', 'Egg Crate'];
export const REAL_LEVELS = ['Spirals', 'Circles', 'Two Moons'];

const server = await createServer({ logLevel: 'error', server: { port: 0, hmr: false } });
await server.listen();
export const home = server.resolvedUrls.local[0];
const browser = await chromium.launch({
  channel: 'chrome',
  // Lets headless Chrome use the real graphics card on Linux.
  args: ['--use-angle=vulkan', '--enable-features=Vulkan', '--ignore-gpu-blocklist'],
});

export const failures = [];

export function expect(condition, message) {
  if (!condition) throw new Error(message);
}

/** Seeds come from Math.random, so with this a scenario plays the same races every time. */
function fixSeeds() {
  let state = 7;
  Math.random = () => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  };
}

/** Opens a fresh copy of the game, and notes every page error. */
async function openGame({ options = {}, prepare = [], hash = '', address = home } = {}) {
  const context = await browser.newContext({ viewport: DESKTOP, ...options });
  const page = await context.newPage();
  // Real levels take longer to build while other scenarios run.
  page.setDefaultTimeout(45000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  for (const script of [fixSeeds, ...prepare]) await page.addInitScript(script);
  await page.goto(`${address}?renderer=webgl&stats${hash}`);
  await page.locator('.interface > main').waitFor({ state: 'attached' });
  return { context, page, errors };
}

/** Plays one story in a fresh profile. It fails on any page error except the expected ones. */
export async function scenario(name, run, setup) {
  const start = Date.now();
  let game;
  try {
    game = await openGame(setup);
    await run(game.page);
    const errors = game.errors.filter((error) => !setup?.expectedErrors?.test(error));
    expect(errors.length === 0, `Page errors: ${errors.join(' | ')}`);
    console.log(`ok    ${name} (${((Date.now() - start) / 1000).toFixed(1)} s)`);
  } catch (error) {
    failures.push(name);
    console.log(`FAIL  ${name}: ${error.message}`);
  } finally {
    await game?.context.close();
  }
}

export async function closeAll() {
  await browser.close();
  await server.close();
}

/** Runs axe on the current screen. Serious and critical issues fail. */
export async function checkAccessibility(page, screen) {
  // Contrast can only be judged once the screen change has finished.
  await page.waitForTimeout(500);
  if (!(await page.evaluate(() => 'axe' in window))) await page.addScriptTag({ path: axePath });
  const { violations } = await page.evaluate(() => window.axe.run(document));
  const serious = violations.filter(({ impact }) => impact === 'serious' || impact === 'critical');
  const minor = violations.filter((violation) => !serious.includes(violation));
  if (minor.length > 0)
    console.log(
      `      ${screen}, minor: ${minor.map(({ id, nodes }) => `${id} at ${nodes.map((node) => node.target)}`)}`,
    );
  const details = serious.map(({ id, nodes }) => `${id} at ${nodes.map((node) => node.target)}`);
  expect(serious.length === 0, `axe on ${screen}: ${details.join('; ')}`);
}

export const board = (page, level) => page.locator('.board', { hasText: level });
export const button = (page, name) => page.getByRole('button', { name, exact: true });
export const openLevels = (page) => button(page, 'Play').click();
export const announcer = (page) => page.locator('body > [role="status"]');
export const resultHeading = (page) => page.locator('.result h1');
export const readStep = async (page) =>
  Number((await page.locator('.step').innerText()).match(/\d+/)[0]);
export const focusedText = (page) => page.evaluate(() => document.activeElement?.textContent ?? '');

/** Picks a level. A real one is built first. */
export async function openBriefing(page, level) {
  await board(page, level).click();
  await button(page, 'Start').waitFor();
}

export async function startRace(page, level) {
  await openBriefing(page, level);
  await button(page, 'Start').click();
  await page.locator('.skip').click();
}

export async function endRace(page) {
  await page.getByRole('button', { name: 'End race' }).first().click();
  await resultHeading(page).waitFor();
}

export async function moveSlider(page, id, value) {
  await page.locator(`#${id}`).fill(String(value));
}

export async function waitForSteps(page, count) {
  await page.waitForFunction(
    (steps) => Number(document.querySelector('.step')?.textContent.match(/\d+/)?.[0]) >= steps,
    count,
  );
}
