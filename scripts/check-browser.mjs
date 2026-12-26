// Plays the game in the installed Chrome. Run with: npm run check:browser
import {
  checkEscape,
  checkInterruptions,
  playByKeyboard,
  playEggCrate,
  playLongBend,
} from './browser/formula-levels.mjs';
import {
  FORMULA_LEVELS,
  PHONE,
  REAL_LEVELS,
  closeAll,
  expect,
  failures,
  home,
  scenario,
} from './browser/harness.mjs';
import { checkFrameRate, checkLeaks } from './browser/performance.mjs';
import {
  checkPublished,
  closePublished,
  publishedHome,
  watchPolicy,
} from './browser/published.mjs';
import {
  breakFirstWorker,
  interruptBuilds,
  playOnPhone,
  playRealLevel,
  recoverFromCrash,
} from './browser/real-levels.mjs';
import {
  checkMoments,
  checkSound,
  checkZoom,
  closePauseByGesture,
  listenToSounds,
  loseFonts,
  loseGraphics,
  loseSceneCode,
  playWithoutWorkers,
  refuseWorkers,
  waitForSceneCode,
} from './browser/resilience.mjs';
import {
  blockCopies,
  catchCopies,
  openBadLinks,
  openChallenge,
  openRun,
  shareRun,
} from './browser/shared-links.mjs';
import { blockStorage, damageStorage, playAnyway } from './browser/storage.mjs';
import { checkTouchTargets } from './browser/touch.mjs';

const touch = { viewport: PHONE, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };

/** The number shown in the lab, which has to be the same in every browser. */
async function checkFingerprint(page) {
  await page.goto(`${home}lab.html`);
  await page.locator('#fingerprint', { hasText: /[0-9a-f]{8}/ }).waitFor();
  console.log(`      Chrome shows ${await page.locator('#fingerprint').innerText()}`);
  const note = await page.locator('#fingerprint-note').innerText();
  expect(note.startsWith('As expected'), `This browser calculates differently: ${note}`);
}

/** One profile plays and shares. Others open its links. */
async function checkSharing() {
  let shared;
  await scenario(
    'share a run',
    async (page) => {
      shared = await shareRun(page);
    },
    { prepare: [catchCopies] },
  );
  if (!shared) return;
  const { run, challenge } = shared;
  const damaged = [
    run.slice(0, -5),
    `#run=${'A'.repeat(5000)}`,
    '#run=<img src=x onerror=alert(1)>',
  ];
  await Promise.all([
    scenario('watch and race a run', (page) => openRun(page, shared), { hash: run }),
    scenario('challenge link, copying blocked', openChallenge, {
      hash: challenge,
      prepare: [blockCopies],
    }),
    scenario('damaged and hostile links', (page) => openBadLinks(page, damaged)),
  ]);
}

/** Groups run one after another, so that the computer is busy but not swamped. */
async function playInGroups() {
  await Promise.all([
    scenario('Four Valleys by keyboard only', playByKeyboard),
    scenario('The Long Bend with sliders', playLongBend),
    scenario('Egg Crate on a phone', playEggCrate, { options: touch }),
    checkSharing(),
  ]);
  await Promise.all([
    ...REAL_LEVELS.map((level) =>
      scenario(`${level} to the end`, (page) => playRealLevel(page, level)),
    ),
    scenario('escape', checkEscape, { options: { reducedMotion: 'reduce' } }),
    scenario('engine fingerprint', checkFingerprint),
  ]);
  await Promise.all([
    scenario('cancelled builds and quick changes', interruptBuilds),
    scenario('crashed worker', recoverFromCrash, { prepare: [breakFirstWorker] }),
    scenario('Spirals on a phone with less motion', playOnPhone, {
      options: { ...touch, reducedMotion: 'reduce' },
    }),
    scenario('touch targets and page width', checkTouchTargets, {
      options: { viewport: PHONE, hasTouch: true },
    }),
  ]);
  await Promise.all([
    scenario('pause, hidden tab, resize, restart, new level, typing', checkInterruptions),
    scenario('blocked storage', playAnyway, { prepare: [blockStorage] }),
    scenario('damaged storage', playAnyway, { prepare: [damageStorage] }),
    scenario('published build in a subfolder', checkPublished, {
      address: publishedHome,
      prepare: [watchPolicy],
    }),
  ]);
  await Promise.all([
    scenario('lost graphics', loseGraphics, { expectedErrors: /context lost/i }),
    scenario('3D code that never arrives', loseSceneCode, {
      expectedErrors: /race-scene|ERR_FAILED/,
    }),
    scenario('3D code that arrives late', waitForSceneCode),
    scenario('fonts that never arrive', loseFonts, { expectedErrors: /ERR_FAILED/ }),
    scenario('back gesture during a pause', closePauseByGesture),
    scenario('no workers at all', playWithoutWorkers, { prepare: [refuseWorkers] }),
  ]);
  await Promise.all([
    scenario('countdown, finish and a phone on its side', checkMoments),
    scenario('200% zoom', checkZoom, {
      options: { viewport: { width: 720, height: 450 }, deviceScaleFactor: 2 },
    }),
    scenario('sound', checkSound, { prepare: [listenToSounds] }),
  ]);
}

// Nothing else may use the graphics card while the frame rate is measured.
if (!process.argv.includes('--skip-fps')) await scenario('60 fps on WebGL 2', checkFrameRate);
await Promise.all([
  playInGroups(),
  scenario('no leaks over real levels', (page) =>
    checkLeaks(page, REAL_LEVELS, { warmUp: 3, rounds: 10 }),
  ),
  scenario('no leaks over formula levels', (page) =>
    checkLeaks(page, FORMULA_LEVELS, { warmUp: 3, rounds: 6 }),
  ),
]);

await closePublished();
await closeAll();
if (failures.length > 0) {
  console.error(`${failures.length} browser checks failed`);
  process.exit(1);
}
console.log('Browser checks passed');
