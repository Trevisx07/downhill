import type { BuildStatus } from '../game/build-status';
import type { FlowState } from '../game/flow';
import type { LiveRace } from '../game/game';
import type { SaveData } from '../game/save-data';
import type { Trouble } from '../game/progress-monitor';
import type { Palette } from '../styles/palette';
import { createBuild } from './build-screen';
import { create, setText } from './dom';
import { readKey } from './keyboard';
import { createProblem, createShared } from './link-screens';
import { createBriefing, createLevels, createTitle } from './menu-screens';
import { createRace } from './race-screen';
import { createResult } from './result-screen';
import { createNotice } from './notice';
import { type Failure, announceFinish, hintText, text } from './text';
import type { Send, View, ViewContext } from './view';
import './interface.css';

/** Pixels that panels cover on each side of the page. */
export interface Cover {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

export interface InterfaceOptions {
  readonly palette: Palette;
  readonly send: Send;
  readonly onCoverChange: (cover: Cover) => void;
}

/** Shows the screen for the current state and turns input into actions. */
export class Interface {
  readonly #options: InterfaceOptions;
  readonly #root = create('div', { class: 'interface' });
  readonly #announcer = create('div', {
    class: 'visually-hidden',
    attributes: { role: 'status' },
  });
  #state: FlowState;
  #live: LiveRace | null;
  #save: SaveData;
  #view: View;
  /** The state the visible screen was made for. */
  #shownState: FlowState;
  #announcedHint: Trouble | null = null;
  readonly #loading = create(
    'p',
    { class: 'loading', attributes: { role: 'status' } },
    text.loading,
  );
  /** Without a 3D view the game stands still behind a notice. */
  #hasFailed = false;
  /** Watches the page and the panels, because some of them open and close. */
  readonly #sizes = new ResizeObserver(() => {
    this.#measure();
  });

  constructor(options: InterfaceOptions, state: FlowState, live: LiveRace | null, save: SaveData) {
    this.#options = options;
    this.#state = state;
    this.#shownState = state;
    this.#live = live;
    this.#save = save;
    this.#view = this.#createView(state);
    document.body.append(this.#root, this.#announcer);
    this.#openView();

    addEventListener('keydown', (event) => {
      const action = readKey(event, this.#state);
      if (!action || this.#hasFailed) return;
      event.preventDefault();
      options.send(action);
    });
    // A clicked button would keep the focus and swallow the next Space, which means pause.
    this.#root.addEventListener('click', (event) => {
      const isPointer = event.detail > 0;
      const button =
        event.target instanceof Element ? event.target.closest('.tool, summary') : null;
      if (isPointer && button instanceof HTMLElement) button.blur();
    });
  }

  showState(state: FlowState, live: LiveRace | null): void {
    if (this.#hasFailed) return;
    const previous = this.#state;
    this.#state = state;
    this.#live = live;
    this.#announce(state, live);
    if (isSameScreen(state, previous)) {
      if (isSameScreen(state, this.#shownState)) this.#view.showState?.(state, live);
      return;
    }
    changeScreen(() => {
      // Several changes can arrive before the browser is ready, so only the last one counts.
      if (isSameScreen(this.#state, this.#shownState)) return;
      this.#view = this.#createView(this.#state);
      this.#openView();
    });
  }

  /** Call once per frame. */
  showRace(live: LiveRace): void {
    this.#live = live;
    this.#view.showRace?.(live);
    if (live.hint !== this.#announcedHint) {
      this.#announcedHint = live.hint;
      if (live.hint) this.#say(hintText[live.hint]);
    }
  }

  /** Call once per frame of a build. */
  showBuild(status: BuildStatus): void {
    this.#view.showBuild?.(status);
  }

  showSave(save: SaveData): void {
    this.#save = save;
    this.#view.showSave?.(save);
  }

  /** Says that the 3D view is still on its way. */
  showLoading(isLoading: boolean): void {
    if (isLoading) this.#root.append(this.#loading);
    else this.#loading.remove();
  }

  showFailure(failure: Failure): void {
    if (this.#hasFailed) return;
    this.#hasFailed = true;
    this.showLoading(false);
    const notice = createNotice(failure);
    this.#root.append(notice);
    notice.showModal();
  }

  #createView(state: FlowState): View {
    this.#shownState = state;
    const context: ViewContext = {
      send: this.#options.send,
      palette: this.#options.palette,
      save: this.#save,
    };
    switch (state.screen) {
      case 'title':
        return createTitle(context);
      case 'levels':
        return createLevels(context, state.level);
      case 'briefing':
        return createBriefing(context, state.plan);
      case 'building':
        return createBuild(context, state.level);
      case 'problem':
        return createProblem(context, state);
      case 'shared':
        return createShared(context, state);
      case 'racing':
      case 'paused':
        if (!this.#live) throw new Error('There is no race to show');
        return createRace(context, state.plan, this.#live);
      case 'result':
        return createResult(context, state);
    }
  }

  #openView(): void {
    // The loading note may be there too, and it stays.
    this.#root.querySelector('main')?.remove();
    this.#root.prepend(this.#view.element);
    this.#view.firstFocus.focus({ preventScroll: true });
    this.#view.showState?.(this.#state, this.#live);
    this.#measure();
    this.#sizes.disconnect();
    for (const element of [this.#root, ...this.#findPanels()]) this.#sizes.observe(element);
  }

  #findPanels(): NodeListOf<Element> {
    return this.#root.querySelectorAll('[data-cover]');
  }

  /** Finds the space left between the panels. The CSS says which edge each one sits on. */
  #measure(): void {
    this.#view.resize?.();
    const cover = { left: 0, right: 0, top: 0, bottom: 0 };
    for (const panel of this.#findPanels()) {
      const { left, right, top, bottom } = panel.getBoundingClientRect();
      switch (getComputedStyle(panel).getPropertyValue('--edge').trim()) {
        case 'left':
          cover.left = right;
          break;
        case 'right':
          cover.right = innerWidth - left;
          break;
        case 'top':
          cover.top = Math.max(cover.top, bottom);
          break;
        case 'bottom':
          cover.bottom = innerHeight - top;
          break;
      }
    }
    this.#options.onCoverChange(cover);
  }

  #announce(state: FlowState, live: LiveRace | null): void {
    if (state.screen !== 'racing' || !live) return;
    if (state.phase.name === 'running' && live.step === 0) this.#say(text.announce.start);
    if (state.phase.name === 'finishing')
      this.#say(announceFinish(live.player, state.plan.isWatching));
  }

  #say(words: string): void {
    setText(this.#announcer, words);
  }
}

/** Links can open the same level again with another map, seed or run. */
function isSameScreen(a: FlowState, b: FlowState): boolean {
  if (getScreenKey(a) !== getScreenKey(b)) return false;
  if (!('plan' in a) || !('plan' in b)) return true;
  const { course, seed, shared } = a.plan;
  return course === b.plan.course && seed === b.plan.seed && shared === b.plan.shared;
}

/** A pause is a dialog on top of the race, so both share one screen. */
function getScreenKey(state: FlowState): string {
  const { screen, level } = state;
  switch (screen) {
    case 'title':
    case 'levels':
      return screen;
    case 'problem':
      return `${screen} ${state.problem}`;
    case 'racing':
    case 'paused':
      return `racing ${level.id} ${state.plan.isWatching ? 'watching' : 'playing'}`;
    default:
      return `${screen} ${level.id}`;
  }
}

function changeScreen(update: () => void): void {
  const canAnimate =
    'startViewTransition' in document &&
    !document.hidden &&
    !matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!canAnimate) {
    update();
    return;
  }
  // A newer change cuts this one short, which rejects `ready` and is fine.
  document.startViewTransition(update).ready.catch(() => undefined);
}
