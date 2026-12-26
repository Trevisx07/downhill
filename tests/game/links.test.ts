import { describe, expect, it } from 'vitest';
import { ENGINE } from '../../src/core/fingerprint';
import { NumberHash } from '../../src/core/hash';
import type { Level } from '../../src/core/race/levels';
import { Race, hashResult, repeatRun } from '../../src/core/race/race';
import { Random } from '../../src/core/random';
import { ByteReader, ByteWriter, DamagedDataError, readBytes } from '../../src/game/byte-code';
import { CONTROL_NAMES, getScale, moveControl } from '../../src/game/controls';
import {
  type Challenge,
  MOST_CHARACTERS,
  encodeChallenge,
  encodeRun,
  readLink,
  unpackRun,
} from '../../src/game/links';
import { getFormula, getLevel } from './helpers';

const challenge: Challenge = { level: getLevel('rastrigin'), mapSeed: 0, raceSeed: 4294967295 };
const level = getFormula('rastrigin');

/** Plays with random slider moves, several of them before the same step now and then. */
function playWildly(
  raceLevel: Level,
  seed: number,
  moves: number,
  { stepsBetween = 12, highestRate = 0.5 } = {},
): Race {
  const random = new Random(seed);
  const race = new Race(raceLevel, challenge.raceSeed);
  let settings = raceLevel.playerSettings;
  for (let move = 0; move < moves && !race.isPlayerDone; move++) {
    const name = CONTROL_NAMES[Math.floor(3 * random.uniform())];
    const { min, max } = getScale(name);
    // A high learning rate would end most runs early.
    const reach = name === 'learningRate' ? highestRate : 1;
    settings = moveControl(settings, name, min + reach * random.uniform() * (max - min), raceLevel);
    race.setPlayerSettings(settings);
    const steps = Math.floor(stepsBetween * random.uniform());
    for (let step = 0; step < steps && !race.isPlayerDone; step++) race.advance();
  }
  while (!race.isPlayerDone) race.advance();
  return race;
}

function encode(race: Race): string {
  const link = encodeRun(challenge, race.level, race.run, hashResult(race.player));
  if (!link) throw new Error('The run does not fit');
  return link;
}

/** A link with any content and a correct check, as someone who read our code could make it. */
function forge(kind: 'challenge' | 'run', write: (writer: ByteWriter) => void): string {
  const writer = new ByteWriter();
  write(writer);
  const { value } = new NumberHash().add(...writer.bytes);
  writer.byte(value & 255);
  writer.byte((value >>> 8) & 255);
  return `#${kind}=${writer.toText()}`;
}

function writeHead(writer: ByteWriter, id = 'rastrigin', mapSeed = 0): void {
  writer.byte(1);
  writer.number(ENGINE.version);
  writer.text(id);
  writer.number(mapSeed);
  writer.number(7);
}

describe('links', () => {
  it('bring back a challenge', () => {
    const network: Challenge = { level: getLevel('moons'), mapSeed: 3000000000, raceSeed: 0 };
    for (const sent of [challenge, network]) {
      const link = encodeChallenge(sent);
      expect(link).toMatch(/^#challenge=[\w-]+$/);
      expect(link.length).toBeLessThan(60);
      expect(readLink(link)).toEqual({ kind: 'challenge', challenge: sent });
    }
  });

  it('bring back runs that end exactly the same', () => {
    for (let seed = 0; seed < 25; seed++) {
      const race = playWildly(level, seed, 60);
      const reading = readLink(encode(race));
      if (reading?.kind !== 'run') throw new Error(`Read a ${reading?.kind}`);
      const run = unpackRun(reading.run, level);
      const end = repeatRun(level, reading.challenge.raceSeed, run);
      expect(end).toEqual(race.player);
      expect(hashResult(end)).toBe(reading.run.result);
    }
  });

  it('stay short for busy runs, and give up on absurd ones', () => {
    const race = playWildly(level, 1, 150, { stepsBetween: 15, highestRate: 0.05 });
    const { inputs, steps } = race.run;
    const busy = encode(race);
    console.log(`${inputs.length} slider moves in ${steps} steps: ${busy.length} characters`);
    expect(inputs.length).toBeGreaterThan(100);
    expect(busy.length).toBeLessThan(700);
    const absurd = playWildly(level, 1, 5000, { stepsBetween: 2, highestRate: 0.05 });
    expect(encodeRun(challenge, level, absurd.run, 0)).toBeNull();
  });

  it('leave out changes that did nothing', () => {
    const race = new Race(level, challenge.raceSeed);
    for (let step = 0; step < 50; step++) {
      race.setPlayerSettings(level.playerSettings);
      race.advance();
    }
    const quiet = new Race(level, challenge.raceSeed);
    for (let step = 0; step < 50; step++) quiet.advance();
    expect(encode(race)).toBe(encode(quiet));
  });

  it('are not mistaken for other addresses', () => {
    for (const hash of ['', '#', '#top', '#Run=abc', 'run=abc']) expect(readLink(hash)).toBeNull();
  });
});

describe('damaged and hostile links', () => {
  const good = encode(playWildly(level, 3, 40));

  it('are noticed after a cut at any place', () => {
    for (let length = '#run='.length; length < good.length; length++) {
      expect(readLink(good.slice(0, length))).toEqual({ kind: 'damaged' });
    }
  });

  it('are noticed after any single character changes', () => {
    const swapped = (text: string, i: number) =>
      text.slice(0, i) + (text[i] === 'A' ? 'B' : 'A') + text.slice(i + 1);
    let missed = 0;
    for (let i = '#run='.length; i < good.length; i++) {
      if (readLink(swapped(good, i))?.kind === 'run') missed++;
    }
    // The last character can hold unused bits.
    expect(missed).toBeLessThanOrEqual(1);
  });

  it.each([
    '#run=',
    '#challenge=',
    '#challenge=%00%00',
    '#run=<img src=x onerror=alert(1)>',
    '#run=javascript:alert(1)',
    '#run=🏔🏔🏔🏔',
    `#run=${'A'.repeat(MOST_CHARACTERS + 1)}`,
    `#run=${'A'.repeat(1e6)}`,
  ])('are refused: %.40s', (hash) => {
    expect(readLink(hash)).toEqual({ kind: 'damaged' });
  });

  it('never crash the reader, whatever they hold', () => {
    const random = new Random(9);
    for (let i = 0; i < 3000; i++) {
      const link = forge(i % 2 === 0 ? 'run' : 'challenge', (writer) => {
        if (i % 3 !== 0) writeHead(writer);
        const length = Math.floor(40 * random.uniform());
        for (let byte = 0; byte < length; byte++) writer.byte(Math.floor(256 * random.uniform()));
      });
      const reading = readLink(link);
      if (reading?.kind !== 'run') continue;
      expect(reading.run.steps).toBeLessThanOrEqual(10_000);
      expect(reading.run.changes.every(({ step }) => step < reading.run.steps)).toBe(true);
      expect(repeatRun(level, 7, unpackRun(reading.run, level)).steps).toBeLessThanOrEqual(
        level.stepLimit,
      );
    }
  });

  it.each<[string, (writer: ByteWriter) => void]>([
    [
      'an unknown level',
      (writer) => {
        writeHead(writer, 'constructor');
      },
    ],
    [
      'a map seed on a formula',
      (writer) => {
        writeHead(writer, 'rastrigin', 5);
      },
    ],
    [
      'something after the end',
      (writer) => {
        writeHead(writer);
        writer.byte(1);
      },
    ],
  ])('are refused with a correct check but %s', (_, write) => {
    expect(readLink(forge('challenge', write))).toEqual({ kind: 'damaged' });
  });

  it.each<[string, readonly number[]]>([
    ['no steps', [0, 0]],
    ['a million steps', [192, 132, 61, 0]],
    ['a number that never ends', [255, 255, 255, 255, 255, 255, 255]],
    ['a change of nothing', [10, 0, 0b000_00001]],
    ['a change after the last step', [10, 0, 0b001_01010, 50]],
    ['a learning rate beyond the slider', [10, 0, 0b001_00000, 101]],
    ['a batch size beyond the slider', [10, 0, 0b100_00000, 9]],
    ['a change without its value', [10, 0, 0b001_00000]],
  ])('are refused for a run with %s', (_, bytes) => {
    const link = forge('run', (writer) => {
      writeHead(writer);
      bytes.forEach((byte) => {
        writer.byte(byte);
      });
    });
    expect(readLink(link)).toEqual({ kind: 'damaged' });
  });

  it('say when they come from another version, and keep the level if it is known', () => {
    const newer = forge('run', (writer) => {
      writer.byte(1);
      writer.number(ENGINE.version + 1);
      writer.text('rastrigin');
      writer.number(0);
      writer.number(7);
      writer.byte(99);
    });
    expect(readLink(newer)).toEqual({
      kind: 'otherVersion',
      challenge: { level: getLevel('rastrigin'), mapSeed: 0, raceSeed: 7 },
    });
    const newFormat = forge('run', (writer) => {
      writer.byte(2);
    });
    expect(readLink(newFormat)).toEqual({ kind: 'otherVersion', challenge: null });
  });
});

describe('byte code', () => {
  it('brings back bytes, numbers and text', () => {
    const numbers = [0, 1, 127, 128, 300, 65535, 4294967295];
    const writer = new ByteWriter();
    writer.text('moons');
    numbers.forEach((value) => {
      writer.number(value);
    });
    const reader = new ByteReader(readBytes(writer.toText()));
    expect(reader.text()).toBe('moons');
    expect(numbers.map(() => reader.number())).toEqual(numbers);
    expect(reader.isAtEnd).toBe(true);
    expect(() => reader.byte()).toThrow(DamagedDataError);
  });
});
