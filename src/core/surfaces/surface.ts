export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface Domain {
  readonly xMin: number;
  readonly xMax: number;
  readonly yMin: number;
  readonly yMax: number;
}

/** A loss over two parameters. Values are the true loss, never the display height. */
export interface Surface {
  readonly domain: Domain;
  readonly minima: readonly Point[];
  readonly start: Point;
  readonly value: (x: number, y: number) => number;
  readonly gradient: (x: number, y: number) => Point;
}

export function contains({ xMin, xMax, yMin, yMax }: Domain, { x, y }: Point): boolean {
  return x >= xMin && x <= xMax && y >= yMin && y <= yMax;
}
