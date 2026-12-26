import type { FlowState, RacePlan } from '../game/flow';
import type { LiveRace } from '../game/game';
import type { Trouble } from '../game/progress-monitor';
import type { CameraView } from '../game/save-data';
import { ControlPanel } from './control-panel';
import { create, createButton, setText } from './dom';
import { type IconName, createIcon, createMarker } from './icons';
import { LossChart } from './loss-chart';
import { NetworkPanel } from './network-panel';
import { SoundSwitch } from './sound-switch';
import { Standings } from './standings';
import { describeAim, describeFinish, formatLoss, hintText, nameRacers, text } from './text';
import type { Send, View, ViewContext } from './view';

/** Numbers that change faster than this cannot be read. */
const REFRESH_MS = 100;
const CHART_REFRESH_MS = 200;
/** Slower still, because noise swaps close racers all the time. */
const ORDER_REFRESH_MS = 600;

export function createRace(
  { send, palette, save }: ViewContext,
  plan: RacePlan,
  firstLive: LiveRace,
): View {
  const { level } = plan.course;
  const heading = create('h1', {}, level.title);
  // Not an output element, because screen readers would announce every change.
  const loss = create('span', { class: 'loss' });
  const step = create('span', { class: 'step' });
  const standings = new Standings(nameRacers(plan.isWatching));
  const chart = new LossChart(palette, text.result.chart);
  const panel = new ControlPanel(send, plan);
  const camera = createButton('tool', () => {
    send({ type: 'switchCamera' });
  });
  const { paintNetwork } = firstLive;
  const network = paintNetwork && new NetworkPanel(palette, paintNetwork);
  const hint = createHintBox(send);
  const banner = create('div', { class: 'banner', attributes: { 'aria-hidden': 'true' } });
  const skip = createButton(
    'plain-button skip',
    () => {
      send({ type: 'skipIntro' });
    },
    text.race.skip,
  );
  skip.setAttribute('aria-describedby', 'aim');
  // Someone who has never finished a race also learns who the others are, and what to try first.
  const isNew = !plan.isWatching && Object.keys(save.best).length === 0;
  const aim = create(
    'div',
    { class: 'aim', attributes: { id: 'aim' } },
    create('p', { class: 'aim-goal' }, describeAim(plan.course.race.surface.minima.length)),
    isNew ? create('p', {}, text.race.rivals) : null,
  );
  const sound = new SoundSwitch(send, save);
  const pause = createPauseDialog(send, sound.element);
  // The back gesture of a phone closes a dialog without asking the game.
  pause.addEventListener('close', () => {
    if (!pause.open) send({ type: 'resume' });
  });

  const board = create(
    'section',
    { class: 'race-board', attributes: { 'aria-label': text.race.race, 'data-cover': '' } },
    create('header', { class: 'race-name' }, createMarker(level.trail), heading),
    create(
      'div',
      { class: 'readout' },
      create('span', { class: 'readout-name' }, text.race.loss),
      loss,
      step,
    ),
    standings.element,
    chart.element,
    create(
      'div',
      { class: 'tools' },
      camera,
      createTool('restart', text.race.restart, 'R', () => {
        send({ type: 'restart' });
      }),
      createTool('pause', text.race.pause, 'Space', () => {
        send({ type: 'pause' });
      }),
      createTool('end', text.race.end, null, () => {
        send({ type: 'endRace' });
      }),
    ),
  );
  const element = create(
    'main',
    { class: 'race' },
    create('div', { class: 'race-left' }, network?.element ?? null, panel.element),
    board,
    create(
      'div',
      { class: 'race-middle' },
      banner,
      hint.element,
      plan.isWatching ? null : aim,
      skip,
    ),
    pause,
  );

  const firstSettings = firstLive.settings;
  let textAge = Infinity;
  let chartAge = Infinity;
  let orderAge = Infinity;
  let previousTime = performance.now();

  function showRace(live: LiveRace): void {
    const time = performance.now();
    textAge += time - previousTime;
    chartAge += time - previousTime;
    orderAge += time - previousTime;
    previousTime = time;
    panel.grip.show(live.grip.load, live.grip.zone);
    panel.show(live.settings);
    network?.show(time);
    if (textAge >= REFRESH_MS) {
      textAge = 0;
      setText(loss, formatLoss(live.player.loss));
      setText(step, `${text.race.step} ${live.step} of ${live.stepLimit}`);
      const needsPush = isNew && live.step > 0 && live.settings === firstSettings;
      hint.show(live.hint, needsPush);
    }
    if (orderAge >= ORDER_REFRESH_MS) {
      orderAge = 0;
      standings.show(live.order);
    }
    if (chartAge >= CHART_REFRESH_MS) {
      chartAge = 0;
      chart.draw(live);
    }
  }

  function showState(state: FlowState, live: LiveRace | null): void {
    if (state.screen === 'paused') {
      if (!pause.open) pause.showModal();
      return;
    }
    if (pause.open) pause.close();
    if (state.screen !== 'racing' || !live) return;
    const { phase } = state;
    const isIntro = phase.name === 'sweep' || phase.name === 'countdown';
    const hadFocus = document.activeElement === skip;
    skip.hidden = aim.hidden = !isIntro;
    if (hadFocus && !isIntro) (plan.isWatching ? camera : panel.firstSlider).focus();
    if (phase.name === 'countdown') showBanner(banner, String(phase.count), 'count');
    else if (phase.name === 'finishing') {
      showBanner(banner, describeFinish(live.player, plan.isWatching), live.player.status);
    } else banner.replaceChildren();
    // A fresh race or a finish should show at once, not at the next refresh.
    textAge = chartAge = orderAge = Infinity;
    network?.refresh();
    showRace(live);
  }

  /** The button names the view it switches to. */
  function showCamera(view: CameraView): void {
    const other = view === 'follow' ? 'map' : 'follow';
    camera.replaceChildren(...createToolFace(other, text.race[other], 'C'));
  }

  showCamera(save.camera);
  showRace(firstLive);
  return {
    element,
    firstFocus: skip,
    showRace,
    showState,
    showSave: (changed) => {
      showCamera(changed.camera);
      sound.show(changed);
    },
    resize: () => {
      chart.resize();
      chartAge = Infinity;
    },
  };
}

function createTool(
  icon: IconName,
  name: string,
  key: string | null,
  onClick: () => void,
): HTMLButtonElement {
  return createButton('tool', onClick, ...createToolFace(icon, name, key));
}

function createToolFace(icon: IconName, name: string, key: string | null): Node[] {
  const face: Node[] = [createIcon(icon), create('span', { class: 'tool-name' }, name)];
  if (key) face.push(create('kbd', { attributes: { 'aria-hidden': 'true' } }, key));
  return face;
}

function showBanner(banner: HTMLElement, content: string, kind: string): void {
  banner.replaceChildren(
    create('span', { class: 'banner-text', attributes: { 'data-kind': kind } }, content),
  );
}

/** Advice for a player who is stuck, with a way out of the race. */
function createHintBox(send: Send): {
  element: HTMLElement;
  /** `needsPush` asks for the first move of a new player. */
  show: (trouble: Trouble | null, needsPush: boolean) => void;
} {
  const words = create('p');
  const end = createButton(
    'plain-button',
    () => {
      send({ type: 'endRace' });
    },
    text.race.end,
  );
  const element = create('div', { class: 'hint' }, createIcon('hint'), words, end);
  element.hidden = true;
  return {
    element,
    show: (trouble, needsPush) => {
      element.hidden = trouble === null && !needsPush;
      end.hidden = trouble === null;
      if (trouble) setText(words, hintText[trouble]);
      else if (needsPush) setText(words, text.race.firstMove);
    },
  };
}

/** A modal dialog, so the browser keeps the focus inside and gives it back afterwards. */
function createPauseDialog(send: Send, sound: HTMLElement): HTMLDialogElement {
  const heading = create('h2', { attributes: { id: 'pause-heading' } }, text.pause.heading);
  const resume = createButton(
    'sign-button',
    () => {
      send({ type: 'resume' });
    },
    text.pause.resume,
  );
  resume.autofocus = true;
  const choices = [
    [text.race.restart, { type: 'restart' }],
    [text.race.end, { type: 'endRace' }],
    [text.pause.levels, { type: 'allLevels' }],
  ] as const;
  return create(
    'dialog',
    { class: 'pause', attributes: { 'aria-labelledby': 'pause-heading' } },
    heading,
    resume,
    ...choices.map(([name, action]) =>
      createButton(
        'plain-button',
        () => {
          send(action);
        },
        name,
      ),
    ),
    sound,
  );
}
