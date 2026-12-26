import type { ControlName } from '../game/controls';
import type { FlowState } from '../game/flow';
import type { GameAction } from '../game/game';

interface ControlKey {
  readonly key: string;
  readonly direction: 1 | -1;
}

/** For each control, the key that raises it and then the key that lowers it. */
export const CONTROL_KEYS: Readonly<Record<ControlName, readonly [ControlKey, ControlKey]>> = {
  learningRate: [
    { key: 'q', direction: 1 },
    { key: 'a', direction: -1 },
  ],
  momentum: [
    { key: 'w', direction: 1 },
    { key: 's', direction: -1 },
  ],
  batchSize: [
    { key: 'e', direction: 1 },
    { key: 'd', direction: -1 },
  ],
};

const NUDGES = new Map<string, GameAction>(
  Object.entries(CONTROL_KEYS).flatMap(([control, keys]) =>
    keys.map(({ key, direction }): [string, GameAction] => [
      key,
      { type: 'nudge', control: control as ControlName, direction },
    ]),
  ),
);

/** What a key press means on the current screen, or null to leave it to the browser. */
export function readKey(event: KeyboardEvent, state: FlowState): GameAction | null {
  if (event.ctrlKey || event.metaKey || event.altKey || isTyping(event.target)) return null;
  const key = event.key.toLowerCase();
  const nudge = state.screen === 'racing' ? NUDGES.get(key) : undefined;
  if (nudge) return nudge;
  // Holding a key down repeats it, which only makes sense for the settings.
  if (event.repeat) return null;

  const isPlaying = state.screen === 'racing' || state.screen === 'paused';
  switch (key) {
    case 'escape':
      return { type: 'back' };
    case 'r':
      return isPlaying || state.screen === 'result' ? { type: 'restart' } : null;
    case 'm':
      return { type: 'switchSound' };
    case 'c':
      return isPlaying ? { type: 'switchCamera' } : null;
    case ' ':
      return isPressable(event.target) ? null : readSpace(state);
    default:
      return null;
  }
}

function readSpace(state: FlowState): GameAction | null {
  if (state.screen === 'paused') return { type: 'resume' };
  if (state.screen !== 'racing') return null;
  const isIntro = state.phase.name === 'sweep' || state.phase.name === 'countdown';
  return { type: isIntro ? 'skipIntro' : 'pause' };
}

/** Space already presses these. */
function isPressable(target: EventTarget | null): boolean {
  return target instanceof Element && target.matches('button, summary');
}

/** A slider takes arrow keys but no letters, so the shortcuts keep working on it. */
function isTyping(target: EventTarget | null): boolean {
  if (target instanceof HTMLInputElement) return target.type !== 'range';
  return (
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement ||
    (target instanceof HTMLElement && target.isContentEditable)
  );
}
