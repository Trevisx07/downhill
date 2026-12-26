import type { Racer } from '../core/race/racer';
import { type GameLevel, findLevel } from './levels';

const CAMERA_VIEWS = ['follow', 'map'] as const;
export type CameraView = (typeof CAMERA_VIEWS)[number];

export interface BestResult {
  /** Fewest steps to the valley, or null if it was never reached. */
  readonly steps: number | null;
  /** Lowest loss at the end of a race that stayed on the map, or null without one. */
  readonly loss: number | null;
  /** The ids of every medal ever won here. */
  readonly medals: readonly string[];
}

export interface SaveData {
  readonly camera: CameraView;
  readonly isSoundOn: boolean;
  /** The level played last, or null before the first race. */
  readonly lastLevel: string | null;
  /** By level id. */
  readonly best: Readonly<Partial<Record<string, BestResult>>>;
}

/** The part of the browser's Storage that saving needs. */
export interface SaveStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export const SAVE_KEY = 'downhill';
/**
 * Raise this when the shape or the meaning of the saved data changes, and teach loadSave to
 * read the version before. Data from a newer version is ignored.
 */
export const SAVE_VERSION = 3;
/** In version 1 every level had the same three medals. */
const SAME_MEDALS_VERSION = 1;
/** Version 2 had no sound, which reads like sound that is off. */
const READABLE_VERSIONS: readonly unknown[] = [SAME_MEDALS_VERSION, 2, SAVE_VERSION];

const EMPTY_SAVE: SaveData = { camera: 'follow', isSoundOn: false, lastLevel: null, best: {} };
const NO_RESULT: BestResult = { steps: null, loss: null, medals: [] };

/** Reads the saved data, keeping every part that makes sense and dropping the rest. */
export function loadSave(store: SaveStore | null): SaveData {
  let saved: unknown;
  try {
    saved = JSON.parse(store?.getItem(SAVE_KEY) ?? 'null');
  } catch {
    // Storage can be blocked, or hold something that is not ours.
    return EMPTY_SAVE;
  }
  if (!isRecord(saved)) return EMPTY_SAVE;
  const { version, camera, isSoundOn, lastLevel } = saved;
  if (!READABLE_VERSIONS.includes(version)) return EMPTY_SAVE;
  const best: Record<string, BestResult> = {};
  for (const [id, value] of Object.entries(isRecord(saved.best) ? saved.best : {})) {
    const level = findLevel(id);
    if (!level) continue;
    const result = readBest(value, level);
    best[id] = version === SAME_MEDALS_VERSION ? addEarnedPars(result, level) : result;
  }
  return {
    camera: CAMERA_VIEWS.find((view) => view === camera) ?? EMPTY_SAVE.camera,
    isSoundOn: isSoundOn === true,
    lastLevel: typeof lastLevel === 'string' ? lastLevel : null,
    best,
  };
}

/** Saves if it can. The game goes on without storage. */
export function writeSave(store: SaveStore | null, save: SaveData): void {
  try {
    store?.setItem(SAVE_KEY, JSON.stringify({ version: SAVE_VERSION, ...save }));
  } catch {
    // Storage can be full or blocked. Results then last until the page closes.
  }
}

/** The best of both. Another tab may have saved results that this one does not know about. */
export function joinBest(ours: SaveData['best'], theirs: SaveData['best']): SaveData['best'] {
  const joined = { ...theirs };
  for (const [id, result = NO_RESULT] of Object.entries(ours)) {
    const { steps, loss, medals } = theirs[id] ?? NO_RESULT;
    joined[id] = {
      steps: findLowest(result.steps, steps),
      loss: findLowest(result.loss, loss),
      medals: [...new Set([...result.medals, ...medals])],
    };
  }
  return joined;
}

/** Fewer steps win. Until the valley has been reached, the lowest loss does. */
export function updateBest(
  previous: BestResult = NO_RESULT,
  { status, steps, loss }: Racer,
  medals: readonly string[],
): { best: BestResult; isNewBest: boolean } {
  const finished = status === 'converged' ? steps : null;
  const lowest = status === 'escaped' ? null : loss;
  const isNewBest =
    finished !== null
      ? finished < (previous.steps ?? Infinity)
      : previous.steps === null && lowest !== null && lowest < (previous.loss ?? Infinity);
  return {
    isNewBest,
    best: {
      steps: findLowest(previous.steps, finished),
      loss: findLowest(previous.loss, lowest),
      medals: [...new Set([...previous.medals, ...medals])],
    },
  };
}

function findLowest(a: number | null, b: number | null): number | null {
  return a === null || b === null ? (a ?? b) : Math.min(a, b);
}

/** A medal that the level no longer has is dropped. */
function readBest(value: unknown, { medals }: GameLevel): BestResult {
  if (!isRecord(value)) return NO_RESULT;
  const { steps, loss, medals: won } = value;
  return {
    steps: isAmount(steps) && Number.isInteger(steps) ? steps : null,
    loss: isAmount(loss) ? loss : null,
    medals: Array.isArray(won) ? medals.map(({ id }) => id).filter((id) => won.includes(id)) : [],
  };
}

/** Par medals are newer than some saved runs, and the best run shows whether it earned them. */
function addEarnedPars(best: BestResult, { medals }: GameLevel): BestResult {
  const { steps } = best;
  const earned = medals.filter(
    ({ id, goal }) =>
      best.medals.includes(id) || (goal.kind === 'par' && steps !== null && steps < goal.steps),
  );
  return { ...best, medals: earned.map(({ id }) => id) };
}

function isAmount(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
