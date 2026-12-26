import { ENGINE, computeFingerprint } from '../core/fingerprint';
import { formatHash } from '../core/hash';
import { FixedStepClock } from '../core/race/fixed-step-clock';
import { Race } from '../core/race/race';
import type { Racer } from '../core/race/racer';
import type { Point } from '../core/surfaces/surface';
import { RaceControls, getElement } from './race-controls';
import { drawHeatmap } from './heatmap';
import { readPalette } from '../styles/palette';
import { RACER_LABELS, RaceView } from './race-view';

interface Session {
  readonly race: Race;
  readonly clock: FixedStepClock;
  readonly heatmap: HTMLCanvasElement;
  readonly trails: Point[][];
}

const palette = readPalette();
const view = new RaceView(getElement('view', HTMLCanvasElement), palette);
const stepText = getElement('step', HTMLSpanElement);
const results = getElement('results', HTMLTableSectionElement);
const controls = new RaceControls(
  () => {
    session = startSession();
  },
  () => {
    session.race.setPlayerSettings(controls.settings);
  },
);
let session = startSession();

function startSession(): Session {
  const race = new Race(controls.level, controls.seed);
  race.setPlayerSettings(controls.settings);
  return {
    race,
    clock: new FixedStepClock(),
    heatmap: drawHeatmap(controls.level, palette),
    trails: race.racers.map(({ position }) => [position]),
  };
}

function update({ race, clock, trails }: Session, elapsedSeconds: number): void {
  for (let steps = clock.tick(elapsedSeconds); steps > 0 && !race.isFinished; steps--) {
    race.advance();
    race.racers.forEach(({ position }, i) => trails[i].push(position));
  }
}

function draw({ race, heatmap, trails }: Session): void {
  const { surface, stepLimit } = race.level;
  view.draw(heatmap, surface.domain, surface.minima, race.racers, trails);
  stepText.textContent = `${race.step} of ${stepLimit}`;
  results.replaceChildren(...race.racers.map(createResultRow));
}

function createResultRow({ id, status, loss, steps }: Racer): HTMLTableRowElement {
  const { name, letter } = RACER_LABELS[id];
  const badge = document.createElement('span');
  badge.className = 'badge';
  badge.dataset.racer = id;
  badge.textContent = letter;

  const row = document.createElement('tr');
  row.insertCell().append(badge, name);
  row.insertCell().textContent = status;
  row.insertCell().textContent = loss.toPrecision(3);
  row.insertCell().textContent = String(steps);
  return row;
}

/** Compares this browser with the number that the tests pin. */
function showFingerprint(): void {
  const fingerprint = computeFingerprint();
  const isExpected = fingerprint === ENGINE.fingerprint;
  getElement('fingerprint', HTMLElement).textContent = formatHash(fingerprint);
  getElement('fingerprint-note', HTMLElement).textContent = isExpected
    ? `As expected for engine version ${ENGINE.version}. Every browser should show this number.`
    : `Engine version ${ENGINE.version} should give ${formatHash(ENGINE.fingerprint)}. Shared runs will not match here.`;
}
showFingerprint();

let previousTime = performance.now();
function runFrame(time: number): void {
  update(session, Math.max(0, time - previousTime) / 1000);
  previousTime = time;
  draw(session);
  requestAnimationFrame(runFrame);
}
requestAnimationFrame(runFrame);
