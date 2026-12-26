import { describe, expect, it } from 'vitest';
import type { Racer } from '../../src/core/race/racer';
import { awardMedals } from '../../src/game/medals';
import { getCourse, getFormula } from './helpers';
import { type Script, idle, play } from './scripted-player';

const SEEDS = Array.from({ length: 40 }, (_, seed) => seed);
/** Shares near a half need more races than that to be reliable. */
const MANY_SEEDS = Array.from({ length: 300 }, (_, seed) => seed);

const scripts: Record<string, Script> = {
  himmelblau: () => ({ learningRate: 0.0003, momentum: 0.8, batchSize: 32 }),
  rosenbrock: () => ({ learningRate: 0.0008, momentum: 0.95, batchSize: 256 }),
  // Shake until the ball drops into the dip with the flag, then settle.
  rastrigin: ({ position: { x, y } }) =>
    Math.abs(x) < 0.5 && Math.abs(y) < 0.5
      ? { learningRate: 0.002, momentum: 0, batchSize: 256 }
      : { learningRate: 0.007, momentum: 0, batchSize: 8 },
};

/** How many of the runs win each medal of a level. */
function countMedals(id: string, script: Script, seeds = SEEDS): Record<string, number> {
  const { medals } = getCourse(id);
  const players: Racer[] = [];
  const wins = seeds.map((seed) => {
    const race = play(getFormula(id), seed, script);
    players.push(race.player);
    return awardMedals(medals, race.racers);
  });
  const counts = Object.fromEntries(
    medals.map((medal) => [medal.id, wins.filter((won) => won.includes(medal.id)).length]),
  );
  const escaped = players.filter(({ status }) => status === 'escaped').length;
  console.log(`${id} of ${seeds.length}: ${JSON.stringify({ ...counts, escaped })}`);
  return counts;
}

describe('scripted players', () => {
  it.each(Object.entries(scripts))('win every medal fairly on %s', (id, script) => {
    const counts = countMedals(id, script);
    expect(counts.valley).toBeGreaterThanOrEqual(0.7 * SEEDS.length);
    for (const count of Object.values(counts)) expect(count).toBeGreaterThan(0);
  });

  it('beat par about half of the time, and the harder par about one time in seven', () => {
    const shareOf = (id: string) => {
      const counts = countMedals(id, scripts[id], MANY_SEEDS);
      return (medal: string) => counts[medal] / MANY_SEEDS.length;
    };
    const crate = shareOf('rastrigin');
    for (const share of [shareOf('rosenbrock')('par'), crate('par')]) {
      expect(share).toBeGreaterThan(0.4);
      expect(share).toBeLessThan(0.6);
    }
    expect(crate('hard-par')).toBeGreaterThan(0.1);
    expect(crate('hard-par')).toBeLessThan(0.2);
  });

  it('never win every medal by leaving the controls alone', () => {
    for (const id of Object.keys(scripts)) {
      const { medals } = getCourse(id);
      for (const seed of SEEDS) {
        const race = play(getFormula(id), seed, idle);
        expect(awardMedals(medals, race.racers).length).toBeLessThan(3);
      }
    }
  });
});
