/**
 * A 32-bit hash over the exact bits of numbers (FNV-1a with a final mix). Two results only get
 * the same hash when every number is the same down to the last digit, apart from rare chance.
 */
export class NumberHash {
  readonly #view = new DataView(new ArrayBuffer(8));
  #hash = 0x811c9dc5;

  add(...values: readonly number[]): this {
    for (const value of values) this.#addOne(value);
    return this;
  }

  addAll(values: Float64Array): this {
    for (const value of values) this.#addOne(value);
    return this;
  }

  /** A whole number from 0 to 2^32 - 1. */
  get value(): number {
    let hash = Math.imul(this.#hash ^ (this.#hash >>> 16), 0x85ebca6b);
    hash = Math.imul(hash ^ (hash >>> 13), 0xc2b2ae35);
    return (hash ^ (hash >>> 16)) >>> 0;
  }

  #addOne(value: number): void {
    // The byte order is fixed, so the hash does not depend on the processor.
    this.#view.setFloat64(0, value, true);
    this.#mix(this.#view.getUint32(0, true));
    this.#mix(this.#view.getUint32(4, true));
  }

  #mix(bits: number): void {
    for (let shift = 0; shift < 32; shift += 8) {
      this.#hash = Math.imul(this.#hash ^ ((bits >>> shift) & 255), 0x01000193);
    }
  }
}

/** Eight digits, for people to compare by eye. */
export function formatHash(hash: number): string {
  return hash.toString(16).padStart(8, '0');
}
