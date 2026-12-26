import { cos, log } from './maths';

const MAX_SEED = 0xffffffff;
const SEED_COUNT = MAX_SEED + 1;
const WARM_UP_ROUNDS = 12;

/** Seeded generator (sfc32). The same seed always gives the same sequence. */
export class Random {
  readonly #seed: number;
  #a: number;
  #b: number;
  #c: number;
  #counter = 1;

  constructor(seed: number) {
    if (!Number.isInteger(seed) || seed < 0 || seed > MAX_SEED) {
      throw new RangeError(`Seed must be a whole number from 0 to ${MAX_SEED}, got ${seed}`);
    }
    this.#seed = seed;
    this.#a = seed | 0;
    this.#b = 0x9e3779b9 | 0;
    this.#c = 0x243f6a88 | 0;
    for (let round = 0; round < WARM_UP_ROUNDS; round++) this.uniform();
  }

  /** Uniform in [0, 1). */
  uniform(): number {
    const output = (this.#a + this.#b + this.#counter) | 0;
    this.#counter = (this.#counter + 1) | 0;
    this.#a = this.#b ^ (this.#b >>> 9);
    this.#b = (this.#c + (this.#c << 3)) | 0;
    this.#c = ((this.#c << 21) | (this.#c >>> 11)) + output;
    this.#c |= 0;
    return (output >>> 0) / SEED_COUNT;
  }

  /** Standard normal, by the Box-Muller transform. */
  normal(): number {
    const radius = Math.sqrt(-2 * log(1 - this.uniform()));
    return radius * cos(2 * Math.PI * this.uniform());
  }

  /**
   * An independent generator for one named purpose. It depends only on the seed and the
   * name, so drawing more numbers from one stream never shifts another.
   */
  stream(name: string): Random {
    return new Random(hashName(this.#seed, name));
  }
}

/** FNV-1a over the name, started from the seed, with a final mix to spread the bits. */
function hashName(seed: number, name: string): number {
  let hash = seed ^ 0x811c9dc5;
  for (let i = 0; i < name.length; i++) {
    hash = Math.imul(hash ^ name.charCodeAt(i), 0x01000193);
  }
  hash = Math.imul(hash ^ (hash >>> 16), 0x85ebca6b);
  hash = Math.imul(hash ^ (hash >>> 13), 0xc2b2ae35);
  return (hash ^ (hash >>> 16)) >>> 0;
}
