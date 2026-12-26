// The finished build, served from a subfolder as GitHub Pages does.
import { build, preview } from 'vite';
import {
  FORMULA_LEVELS,
  REAL_LEVELS,
  button,
  endRace,
  expect,
  openLevels,
  startRace,
  waitForSteps,
} from './harness.mjs';

await build({ logLevel: 'error' });
const server = await preview({ base: '/downhill/', logLevel: 'error', preview: { port: 0 } });
export const publishedHome = server.resolvedUrls.local[0];
export const closePublished = () => server.close();

/** Notes everything that the content policy of the page blocks. */
export function watchPolicy() {
  window.blocked = [];
  document.addEventListener('securitypolicyviolation', ({ violatedDirective, blockedURI }) => {
    window.blocked.push(`${violatedDirective} ${blockedURI}`);
  });
}

export async function checkPublished(page) {
  const files = [];
  page.on('response', (response) => files.push(response));
  await page.reload();
  await openLevels(page);
  await startRace(page, FORMULA_LEVELS[0]);
  await waitForSteps(page, 20);
  await page.keyboard.press('Escape');
  await startRace(page, REAL_LEVELS[0]);
  await waitForSteps(page, 60);
  await endRace(page);
  await button(page, 'Copy my run').waitFor();

  const links = await page.evaluate(() =>
    [...document.querySelectorAll('link[href]:not([rel="canonical"])')].map(({ href }) => href),
  );
  const { icons } = await page.evaluate(async () => (await fetch('./manifest.webmanifest')).json());
  const addresses = [...links, ...icons.map(({ src }) => new URL(src, publishedHome).href)];
  addresses.push(`${publishedHome}sharing.png`);
  for (const address of addresses) {
    expect(address.startsWith(publishedHome), `${address} is outside the subfolder`);
    expect((await page.request.get(address)).ok(), `${address} is missing`);
  }
  const bad = files.filter((file) => !file.ok() && file.status() !== 304);
  expect(bad.length === 0, `Missing files: ${bad.map((file) => file.url())}`);
  const names = files.map((file) => new URL(file.url()).pathname);
  for (const part of ['build-worker', 'race-scene', '.woff2'])
    expect(
      names.some((name) => name.startsWith('/downhill/assets/') && name.includes(part)),
      `${part} should come from the subfolder`,
    );
  const blocked = await page.evaluate(() => window.blocked);
  expect(blocked.length === 0, `Blocked by the content policy: ${blocked.join(', ')}`);
}
