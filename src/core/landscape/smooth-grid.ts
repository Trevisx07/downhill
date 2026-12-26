/**
 * Resamples a square grid to a finer, evenly spaced one with a smooth curve. Along every line it
 * uses a cubic that never leaves the range of the two samples around it (Fritsch and Butland,
 * 1984). So the result has no bumps or dips that the samples do not have, which an ordinary
 * cubic would add next to every steep slope.
 */
export function smoothGrid(
  lines: readonly number[],
  values: Float64Array,
  size: number,
): Float32Array<ArrayBuffer> {
  const count = lines.length;
  const steps = placeSteps(lines, size);
  const slopes = new Float64Array(count);

  const wide = new Float64Array(count * size);
  for (let row = 0; row < count; row++) {
    const start = row * count;
    findSlopes(lines, values, start, 1, slopes);
    for (let column = 0; column < size; column++) {
      wide[row * size + column] = blend(steps[column], values, start, 1, slopes);
    }
  }
  const result = new Float32Array(size * size);
  for (let column = 0; column < size; column++) {
    findSlopes(lines, wide, column, size, slopes);
    for (let row = 0; row < size; row++) {
      result[row * size + column] = blend(steps[row], wide, column, size, slopes);
    }
  }
  return result;
}

/** Where a new sample falls between two old ones, with the weights of the cubic there. */
interface Step {
  readonly index: number;
  readonly from: number;
  readonly to: number;
  readonly fromSlope: number;
  readonly toSlope: number;
}

function placeSteps(lines: readonly number[], size: number): Step[] {
  const first = lines[0];
  const length = lines[lines.length - 1] - first;
  let index = 0;
  return Array.from({ length: size }, (_, i) => {
    const position = first + (length * i) / (size - 1);
    while (index < lines.length - 2 && position >= lines[index + 1]) index++;
    const gap = lines[index + 1] - lines[index];
    const t = (position - lines[index]) / gap;
    const rest = 1 - t;
    return {
      index,
      from: (1 + 2 * t) * rest * rest,
      to: t * t * (3 - 2 * t),
      fromSlope: gap * t * rest * rest,
      toSlope: -gap * t * t * rest,
    };
  });
}

function findSlopes(
  lines: readonly number[],
  values: Float64Array,
  start: number,
  stride: number,
  slopes: Float64Array,
): void {
  const last = lines.length - 1;
  const riseAfter = (i: number) =>
    (values[start + (i + 1) * stride] - values[start + i * stride]) / (lines[i + 1] - lines[i]);
  let before = riseAfter(0);
  slopes[0] = before;
  for (let i = 1; i < last; i++) {
    const after = riseAfter(i);
    // A sample that is higher or lower than both its neighbours stays the top or the bottom.
    slopes[i] =
      before * after <= 0
        ? 0
        : combine(before, after, lines[i] - lines[i - 1], lines[i + 1] - lines[i]);
    before = after;
  }
  slopes[last] = before;
}

/** A weighted harmonic mean, which stays close to the flatter side. */
function combine(before: number, after: number, gapBefore: number, gapAfter: number): number {
  const weightBefore = 2 * gapAfter + gapBefore;
  const weightAfter = gapAfter + 2 * gapBefore;
  return (weightBefore + weightAfter) / (weightBefore / before + weightAfter / after);
}

function blend(
  { index, from, to, fromSlope, toSlope }: Step,
  values: Float64Array,
  start: number,
  stride: number,
  slopes: Float64Array,
): number {
  return (
    from * values[start + index * stride] +
    to * values[start + (index + 1) * stride] +
    fromSlope * slopes[index] +
    toSlope * slopes[index + 1]
  );
}
