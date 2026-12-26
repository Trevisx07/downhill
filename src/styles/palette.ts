export type Rgb = readonly [red: number, green: number, blue: number];

function readToken(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

/** The palette from tokens.css, for drawing on a canvas. */
export function readPalette() {
  return {
    slate: readToken('--color-slate'),
    magma: readToken('--color-magma'),
    gold: readToken('--color-gold'),
    teal: readToken('--color-teal'),
    snow: readToken('--color-snow'),
    headingFont: readToken('--font-heading'),
    numberFont: readToken('--font-number'),
  };
}

export type Palette = ReturnType<typeof readPalette>;

export function parseHex(hex: string): Rgb {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}
