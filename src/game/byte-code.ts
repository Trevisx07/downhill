const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const BITS_PER_CHARACTER = 6;
const LARGEST_NUMBER = 0xffffffff;

/** Something in a link does not make sense. */
export class DamagedDataError extends Error {}

/** Collects bytes and turns them into text that is safe in a web address (base64url). */
export class ByteWriter {
  readonly #bytes: number[] = [];

  get bytes(): readonly number[] {
    return this.#bytes;
  }

  byte(value: number): void {
    this.#bytes.push(value);
  }

  /** A whole number up to 2^32 - 1. Small numbers take fewer bytes. */
  number(value: number): void {
    let rest = value;
    while (rest >= 128) {
      this.#bytes.push(128 + (rest % 128));
      rest = Math.floor(rest / 128);
    }
    this.#bytes.push(rest);
  }

  /** Short plain text. */
  text(value: string): void {
    this.byte(value.length);
    for (let i = 0; i < value.length; i++) this.byte(value.charCodeAt(i));
  }

  toText(): string {
    let text = '';
    let bits = 0;
    let bitCount = 0;
    for (const byte of this.#bytes) {
      bits = (bits << 8) | byte;
      bitCount += 8;
      while (bitCount >= BITS_PER_CHARACTER) {
        bitCount -= BITS_PER_CHARACTER;
        text += ALPHABET[(bits >> bitCount) & 63];
      }
      bits &= (1 << bitCount) - 1;
    }
    return bitCount > 0 ? text + ALPHABET[(bits << (BITS_PER_CHARACTER - bitCount)) & 63] : text;
  }
}

/** Reads what a ByteWriter wrote. It throws DamagedDataError instead of ever guessing. */
export class ByteReader {
  readonly #bytes: readonly number[];
  #position = 0;

  constructor(bytes: readonly number[]) {
    this.#bytes = bytes;
  }

  get isAtEnd(): boolean {
    return this.#position === this.#bytes.length;
  }

  byte(): number {
    if (this.isAtEnd) throw new DamagedDataError('The data ends too early');
    return this.#bytes[this.#position++];
  }

  number(): number {
    let value = 0;
    for (let scale = 1; ; scale *= 128) {
      const byte = this.byte();
      value += (byte % 128) * scale;
      if (value > LARGEST_NUMBER) throw new DamagedDataError('A number is too large');
      if (byte < 128) return value;
    }
  }

  text(): string {
    const length = this.byte();
    let text = '';
    for (let i = 0; i < length; i++) text += String.fromCharCode(this.byte());
    return text;
  }
}

/** Turns text from a ByteWriter back into its bytes. */
export function readBytes(text: string): number[] {
  const bytes: number[] = [];
  let bits = 0;
  let bitCount = 0;
  for (const character of text) {
    const value = ALPHABET.indexOf(character);
    if (value < 0) throw new DamagedDataError('There is a character that does not belong here');
    bits = (bits << BITS_PER_CHARACTER) | value;
    bitCount += BITS_PER_CHARACTER;
    if (bitCount >= 8) {
      bitCount -= 8;
      bytes.push(bits >> bitCount);
      bits &= (1 << bitCount) - 1;
    }
  }
  return bytes;
}
