import { expect, it } from 'vitest';
import { ENGINE, computeFingerprint } from '../../src/core/fingerprint';
import { NumberHash, formatHash } from '../../src/core/hash';

it('has not changed since this engine version, or shared runs would break', () => {
  // If this fails on purpose, raise ENGINE.version along with the new fingerprint.
  expect(formatHash(computeFingerprint())).toBe(formatHash(ENGINE.fingerprint));
});

it('hashes the last bit of a number and the order of numbers', () => {
  const hash = (...values: number[]) => new NumberHash().add(...values).value;
  expect(hash(0.1 + 0.2)).not.toBe(hash(0.3));
  expect(hash(1, 2)).not.toBe(hash(2, 1));
  expect(hash(1, 2)).toBe(hash(1, 2));
  expect(formatHash(10)).toBe('0000000a');
});
