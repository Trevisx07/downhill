import { ENGINE } from '../core/fingerprint';
import { NumberHash } from '../core/hash';
import type { Level } from '../core/race/levels';
import type { InputChange, RecordedRun } from '../core/race/race';
import { ByteReader, ByteWriter, DamagedDataError, readBytes } from './byte-code';
import { CONTROL_NAMES, type ControlName, getScale, moveToTick, toTick } from './controls';
import { type GameLevel, findLevel } from './levels';

/** A level with the seeds that fix its map and its luck. */
export interface Challenge {
  readonly level: GameLevel;
  /** Always 0 on a level that is a formula. */
  readonly mapSeed: number;
  readonly raceSeed: number;
}

/** Slider positions that changed before one step. */
export interface TickChange {
  readonly step: number;
  readonly ticks: Readonly<Partial<Record<ControlName, number>>>;
}

/** A run as it travels in a link. It needs its level before it can be raced. */
export interface PackedRun {
  readonly steps: number;
  readonly changes: readonly TickChange[];
  /** The hash of the result, to prove that a replay went the same way. */
  readonly result: number;
}

export type LinkReading =
  | { readonly kind: 'challenge'; readonly challenge: Challenge }
  | { readonly kind: 'run'; readonly challenge: Challenge; readonly run: PackedRun }
  | { readonly kind: 'damaged' }
  /** Made by a version of the game with other numbers. The level can still be played. */
  | { readonly kind: 'otherVersion'; readonly challenge: Challenge | null };

/** Raise this when the order or the meaning of the bytes changes. */
const FORMAT_VERSION = 1;
const PREFIXES = { challenge: '#challenge=', run: '#run=' } as const;
type LinkKind = keyof typeof PREFIXES;

/** With the address of the page in front, the whole link stays under 2,000 characters. */
export const MOST_CHARACTERS = 1900;
const LARGEST_SEED = 0xffffffff;
const MOST_STEPS = 10_000;
const CHECK_BYTES = 2;
/** A change starts with 3 bits for the controls and 5 bits for the steps since the last one. */
const LONG_GAP = 31;

export function encodeChallenge(challenge: Challenge): string {
  const writer = new ByteWriter();
  writeChallenge(writer, challenge);
  return finish(writer, 'challenge');
}

/** Returns null when the run has too many changes for a link. */
export function encodeRun(
  challenge: Challenge,
  level: Level,
  run: RecordedRun,
  result: number,
): string | null {
  const writer = new ByteWriter();
  writeChallenge(writer, challenge);
  writer.number(run.steps);
  writer.number(result);
  let previousStep = -1;
  for (const { step, ticks } of packChanges(level, run)) {
    const gap = step - previousStep - 1;
    const controls = CONTROL_NAMES.reduce(
      (bits, name, i) => (ticks[name] === undefined ? bits : bits | (1 << i)),
      0,
    );
    writer.byte((controls << 5) | Math.min(gap, LONG_GAP));
    if (gap >= LONG_GAP) writer.number(gap - LONG_GAP);
    for (const name of CONTROL_NAMES) {
      const tick = ticks[name];
      if (tick !== undefined) writer.byte(tick);
    }
    previousStep = step;
  }
  const link = finish(writer, 'run');
  return link.length > MOST_CHARACTERS ? null : link;
}

/** Reads the part of an address after the page. Returns null when it is not one of our links. */
export function readLink(hash: string): LinkReading | null {
  const kind = (Object.keys(PREFIXES) as LinkKind[]).find((name) =>
    hash.startsWith(PREFIXES[name]),
  );
  if (!kind) return null;
  try {
    return parse(hash.slice(PREFIXES[kind].length), kind);
  } catch (error) {
    if (error instanceof DamagedDataError) return { kind: 'damaged' };
    throw error;
  }
}

/** Turns slider positions back into the settings of a level. */
export function unpackRun({ steps, changes }: PackedRun, level: Level): RecordedRun {
  let settings = level.playerSettings;
  const inputs = changes.map(({ step, ticks }): InputChange => {
    for (const name of CONTROL_NAMES) {
      const tick = ticks[name];
      if (tick !== undefined) settings = moveToTick(settings, name, tick, level);
    }
    return { step, settings };
  });
  return { inputs, steps };
}

/** Keeps only the sliders that moved, and only the changes that took effect. */
function packChanges(level: Level, { inputs, steps }: RecordedRun): TickChange[] {
  let previous = level.playerSettings;
  const changes: TickChange[] = [];
  for (const { step, settings } of inputs) {
    if (step >= steps) continue;
    const moved = CONTROL_NAMES.filter((name) => settings[name] !== previous[name]);
    previous = settings;
    if (moved.length === 0) continue;
    const ticks = Object.fromEntries(moved.map((name) => [name, toTick(name, settings, level)]));
    changes.push({ step, ticks });
  }
  return changes;
}

function writeChallenge(writer: ByteWriter, { level, mapSeed, raceSeed }: Challenge): void {
  writer.byte(FORMAT_VERSION);
  writer.number(ENGINE.version);
  writer.text(level.id);
  writer.number(mapSeed);
  writer.number(raceSeed);
}

function finish(writer: ByteWriter, kind: LinkKind): string {
  for (const byte of findCheck(writer.bytes)) writer.byte(byte);
  return PREFIXES[kind] + writer.toText();
}

/** Two bytes that show whether a link was cut short or mistyped on the way. */
function findCheck(bytes: readonly number[]): [number, number] {
  const { value } = new NumberHash().add(...bytes);
  return [value & 255, (value >>> 8) & 255];
}

function parse(text: string, kind: LinkKind): LinkReading {
  demand(text.length <= MOST_CHARACTERS, 'The link is too long');
  const bytes = readBytes(text);
  demand(bytes.length > CHECK_BYTES, 'The link is too short');
  const content = bytes.slice(0, -CHECK_BYTES);
  const check = findCheck(content);
  demand(
    bytes.slice(-CHECK_BYTES).every((byte, i) => byte === check[i]),
    'The link was changed on the way',
  );

  const reader = new ByteReader(content);
  // The rest of another format could mean anything, so nothing more is read.
  if (reader.byte() !== FORMAT_VERSION) return { kind: 'otherVersion', challenge: null };
  const engine = reader.number();
  const level = findLevel(reader.text());
  if (!level) {
    demand(engine !== ENGINE.version, 'There is no such level');
    return { kind: 'otherVersion', challenge: null };
  }
  const challenge = { level, mapSeed: reader.number(), raceSeed: reader.number() };
  demand(challenge.mapSeed <= LARGEST_SEED && challenge.raceSeed <= LARGEST_SEED, 'Bad seed');
  demand(level.ground.kind === 'network' || challenge.mapSeed === 0, 'A formula has one map');
  if (engine !== ENGINE.version) return { kind: 'otherVersion', challenge };
  if (kind === 'run') return { kind, challenge, run: readRun(reader) };
  demand(reader.isAtEnd, 'There is more than a challenge');
  return { kind, challenge };
}

function readRun(reader: ByteReader): PackedRun {
  const steps = reader.number();
  demand(steps > 0 && steps <= MOST_STEPS, 'The run has an impossible length');
  const result = reader.number();
  const changes: TickChange[] = [];
  let previousStep = -1;
  while (!reader.isAtEnd) {
    const head = reader.byte();
    const controls = head >> 5;
    const shortGap = head & LONG_GAP;
    const gap = shortGap === LONG_GAP ? LONG_GAP + reader.number() : shortGap;
    const step = previousStep + 1 + gap;
    demand(controls !== 0 && step < steps, 'A change does nothing or comes too late');
    const ticks: Partial<Record<ControlName, number>> = {};
    CONTROL_NAMES.forEach((name, i) => {
      if ((controls & (1 << i)) !== 0) ticks[name] = readTick(reader, name);
    });
    changes.push({ step, ticks });
    previousStep = step;
  }
  return { steps, changes, result };
}

function readTick(reader: ByteReader, name: ControlName): number {
  const { min, max, ticksPerUnit } = getScale(name);
  const tick = reader.byte();
  demand(
    tick >= Math.round(min * ticksPerUnit) && tick <= Math.round(max * ticksPerUnit),
    'A slider is out of range',
  );
  return tick;
}

function demand(condition: boolean, message: string): asserts condition {
  if (!condition) throw new DamagedDataError(message);
}
