/**
 * Our own versions of the functions that browsers may round differently. They use only + - * /
 * and Math.sqrt, which every engine must round in the same way, plus Math.abs, Math.floor and
 * comparisons, which are exact. The series are plain Taylor series, cut off below the last bit.
 */

const LN2_INVERSE = 1.4426950408889634;
/** ln 2 in two parts. The first has enough zeros at the end that small multiples are exact. */
const LN2_HIGH = 0.6931471803691238;
const LN2_LOW = 1.9082149292705877e-10;
/** The same for a quarter turn. */
const QUARTER_TURN_HIGH = 1.5707963267341256;
const QUARTER_TURN_LOW = 6.077100506506192e-11;
const QUARTER_TURNS_PER_RADIAN = 0.6366197723675814;

const SMALLEST_EXPONENT = -1074;
const LARGEST_EXPONENT = 1023;
const POWERS_OF_TWO = createPowersOfTwo();

/** Beyond these the result is infinite, or closer to 0 than any number. */
const LARGEST_EXP_INPUT = 709.782712893384;
const SMALLEST_EXP_INPUT = -745.1332191019412;
/** From here on, 1 is the closest number to tanh. */
const LARGEST_TANH_INPUT = 22;
const TANH_POINTS_PER_UNIT = 32;
const TANH_POINTS = LARGEST_TANH_INPUT * TANH_POINTS_PER_UNIT;
const TANH_TABLE = createTanhTable();

export function exp(x: number): number {
  if (x > LARGEST_EXP_INPUT) return Infinity;
  if (x < SMALLEST_EXP_INPUT) return 0;
  if (Number.isNaN(x)) return x;
  const exponent = Math.floor(x * LN2_INVERSE + 0.5);
  const rest = x - exponent * LN2_HIGH - exponent * LN2_LOW;
  const scaled = 1 + expMinusOneNearZero(rest);
  // In two steps, because the largest results need a power that is too large on its own.
  const half = Math.floor(exponent / 2);
  return scaled * powerOfTwo(half) * powerOfTwo(exponent - half);
}

export function log(x: number): number {
  if (!(x > 0)) return x === 0 ? -Infinity : Number.NaN;
  if (x === Infinity) return x;
  let mantissa = x;
  let exponent = 0;
  for (let shift = 512; shift >= 1; shift /= 2) {
    while (mantissa >= powerOfTwo(shift)) {
      mantissa *= powerOfTwo(-shift);
      exponent += shift;
    }
    while (mantissa < powerOfTwo(1 - shift)) {
      mantissa *= powerOfTwo(shift);
      exponent -= shift;
    }
  }
  if (mantissa > Math.SQRT2) {
    mantissa /= 2;
    exponent++;
  }

  // log(1 + f) = f - f^2 / 2 + s * (f^2 / 2 + tail), with s = f / (2 + f).
  const f = mantissa - 1;
  const s = f / (2 + f);
  const z = s * s;
  const tail =
    2 *
    z *
    (1 / 3 +
      z *
        (1 / 5 +
          z *
            (1 / 7 +
              z *
                (1 / 9 +
                  z * (1 / 11 + z * (1 / 13 + z * (1 / 15 + z * (1 / 17 + z * (1 / 19)))))))));
  const halfSquare = (f * f) / 2;
  const correction = s * (halfSquare + tail) + exponent * LN2_LOW;
  return exponent * LN2_HIGH - (halfSquare - correction - f);
}

/** log(1 + x), also exact for tiny x. */
export function log1p(x: number): number {
  const sum = 1 + x;
  if (sum === 1 || sum === Infinity) return x;
  return log(sum) + (x - (sum - 1)) / sum;
}

/** `base` must be positive. */
export function pow(base: number, exponent: number): number {
  return exp(exponent * log(base));
}

/**
 * The hottest function of the network. With c the nearest point of a table and r the short rest,
 * tanh(c + r) = T + (1 - T^2) * t / (1 + T * t), where T = tanh(c) and t = tanh(r).
 */
export function tanh(x: number): number {
  if (!(x > -LARGEST_TANH_INPUT && x < LARGEST_TANH_INPUT)) {
    return Number.isNaN(x) ? x : x < 0 ? -1 : 1;
  }
  const point = Math.floor(x * TANH_POINTS_PER_UNIT + 0.5);
  const r = x - point / TANH_POINTS_PER_UNIT;
  const z = r * r;
  const t = r + r * z * (-1 / 3 + z * (2 / 15 + z * (-17 / 315)));
  const entry = 2 * (point + TANH_POINTS);
  const value = TANH_TABLE[entry];
  return value + (TANH_TABLE[entry + 1] * t) / (1 + value * t);
}

/** Accurate for angles up to about a million radians. */
export function sin(x: number): number {
  const quarter = Math.floor(x * QUARTER_TURNS_PER_RADIAN + 0.5);
  return sinOfQuarter(x, quarter, quarter);
}

/** Accurate for angles up to about a million radians. */
export function cos(x: number): number {
  const quarter = Math.floor(x * QUARTER_TURNS_PER_RADIAN + 0.5);
  return sinOfQuarter(x, quarter, quarter + 1);
}

export function square(x: number): number {
  return x * x;
}

/** Length of the vector (x, y). Meant for ordinary sizes, whose squares do not overflow. */
export function hypot(x: number, y: number): number {
  return Math.sqrt(x * x + y * y);
}

/** The sine of what is left of x after `quarter` quarter turns, moved on by `turns` of them. */
function sinOfQuarter(x: number, quarter: number, turns: number): number {
  const rest = x - quarter * QUARTER_TURN_HIGH - quarter * QUARTER_TURN_LOW;
  const place = turns - 4 * Math.floor(turns / 4);
  const value = place % 2 === 0 ? sinNearZero(rest) : cosNearZero(rest);
  return place < 2 ? value : -value;
}

/** For |x| up to an eighth of a turn. */
function sinNearZero(x: number): number {
  const z = x * x;
  const series =
    -1 / 6 +
    z *
      (1 / 120 +
        z *
          (-1 / 5040 +
            z *
              (1 / 362880 +
                z *
                  (-1 / 39916800 +
                    z * (1 / 6227020800 + z * (-1 / 1307674368000 + z / 355687428096000))))));
  return x + x * z * series;
}

/** For |x| up to an eighth of a turn. */
function cosNearZero(x: number): number {
  const z = x * x;
  const series =
    1 / 24 +
    z *
      (-1 / 720 +
        z *
          (1 / 40320 +
            z *
              (-1 / 3628800 + z * (1 / 479001600 + z * (-1 / 87178291200 + z / 20922789888000)))));
  return 1 - (z / 2 - z * z * series);
}

/** exp(x) - 1 for |x| up to half of ln 2. The terms are grouped so the processor can overlap them. */
function expMinusOneNearZero(x: number): number {
  const x2 = x * x;
  const x4 = x2 * x2;
  const first = 1 / 2 + (1 / 6) * x + (1 / 24 + (1 / 120) * x) * x2;
  const second = 1 / 720 + (1 / 5040) * x + (1 / 40320 + (1 / 362880) * x) * x2;
  const third = 1 / 3628800 + (1 / 39916800) * x + (1 / 479001600 + (1 / 6227020800) * x) * x2;
  return x + x2 * (first + (second + third * x4) * x4);
}

function powerOfTwo(exponent: number): number {
  return POWERS_OF_TWO[exponent - SMALLEST_EXPONENT];
}

function createPowersOfTwo(): Float64Array {
  const powers = new Float64Array(LARGEST_EXPONENT - SMALLEST_EXPONENT + 1);
  let power = 1;
  for (let exponent = 0; exponent <= LARGEST_EXPONENT; exponent++) {
    powers[exponent - SMALLEST_EXPONENT] = power;
    power *= 2;
  }
  power = 1;
  for (let exponent = 0; exponent >= SMALLEST_EXPONENT; exponent--) {
    powers[exponent - SMALLEST_EXPONENT] = power;
    power /= 2;
  }
  return powers;
}

/** Pairs of T and 1 - T^2 for evenly spaced points on both sides of 0. */
function createTanhTable(): Float64Array {
  const table = new Float64Array(2 * (2 * TANH_POINTS + 1));
  for (let point = 0; point <= TANH_POINTS; point++) {
    const value = findTanh(point / TANH_POINTS_PER_UNIT);
    for (const side of [-1, 1]) {
      const entry = 2 * (side * point + TANH_POINTS);
      table[entry] = side * value;
      table[entry + 1] = 1 - value * value;
    }
  }
  return table;
}

/** For x from 0 up. With e = exp(2x) - 1, tanh x = e / (e + 2), which is exact for small x too. */
function findTanh(x: number): number {
  const exponent = Math.floor(2 * x * LN2_INVERSE + 0.5);
  const scale = powerOfTwo(exponent);
  const rest = 2 * x - exponent * LN2_HIGH - exponent * LN2_LOW;
  const e = scale * expMinusOneNearZero(rest) + (scale - 1);
  return e / (e + 2);
}
