import type { BuildStatus } from '../game/build-status';
import type { FlowState } from '../game/flow';
import type { GameAction, LiveRace } from '../game/game';
import type { SaveData } from '../game/save-data';
import type { Palette } from '../styles/palette';

export type Send = (action: GameAction) => void;

/** What a screen needs when it opens. */
export interface ViewContext {
  readonly send: Send;
  readonly palette: Palette;
  readonly save: SaveData;
}

/** One screen. It is thrown away when the player leaves it. */
export interface View {
  readonly element: HTMLElement;
  /** Gets the focus when the screen opens. */
  readonly firstFocus: HTMLElement;
  /** The state changed, but the screen stays. */
  readonly showState?: (state: FlowState, live: LiveRace | null) => void;
  /** Called on every frame of a race. */
  readonly showRace?: (live: LiveRace) => void;
  /** Called on every frame of a build. */
  readonly showBuild?: (status: BuildStatus) => void;
  readonly showSave?: (save: SaveData) => void;
  /** The page changed size. */
  readonly resize?: () => void;
}
