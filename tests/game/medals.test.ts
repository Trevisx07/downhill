import { describe, expect, it } from 'vitest';
import { gameLevels } from '../../src/game/levels';
import { GHOST_MEDALS, MOUNTAIN_MEDALS, awardMedals, settleMedals } from '../../src/game/medals';
import { createTestRacer as racer, getCourse } from './helpers';

const finish = (steps: number) => ({ status: 'converged', steps }) as const;
const ghosts = [
  racer('sgd', finish(900)),
  racer('momentum', finish(600)),
  racer('adam', finish(400)),
];

describe('medals', () => {
  it.each([
    [1000, ['valley']],
    [700, ['valley', 'sgd']],
    [300, ['valley', 'sgd', 'all']],
  ])('rewards a finish in %i steps', (steps, medals) => {
    expect(awardMedals(GHOST_MEDALS, [racer('player', finish(steps)), ...ghosts])).toEqual(medals);
  });

  it('gives nothing for leading without reaching the valley', () => {
    const slowGhosts = ghosts.map((ghost) => ({ ...ghost, status: 'running', loss: 9 }) as const);
    for (const { id } of gameLevels) {
      const { medals } = getCourse(id);
      expect(awardMedals(medals, [racer('player', { loss: 0.1 }), ...slowGhosts])).toEqual([]);
      const escaped = racer('player', { status: 'escaped' });
      expect(awardMedals(medals, [escaped, ...slowGhosts])).toEqual([]);
    }
  });

  it.each(['rosenbrock', 'moons'])('asks for fewer steps than par on %s', (id) => {
    const { medals } = getCourse(id);
    const goal = medals.map((medal) => medal.goal).find(({ kind }) => kind === 'par');
    if (goal?.kind !== 'par') throw new Error('This level needs a par');
    const winWith = (steps: number) =>
      awardMedals(medals, [racer('player', finish(steps)), ...ghosts]);
    expect(winWith(goal.steps)).not.toContain('par');
    expect(winWith(goal.steps - 1)).toContain('par');
  });

  it('gives every mountain a par that follows its own pace', () => {
    const parAt = (pace: number) => {
      const { mountain } = getCourse('moons');
      if (!mountain) throw new Error('Two Moons is a mountain');
      return settleMedals(MOUNTAIN_MEDALS, { ...mountain, pace })[2].goal;
    };
    expect(parAt(200)).toEqual({ kind: 'par', steps: 220 });
    expect(parAt(400)).toEqual({ kind: 'par', steps: 400 });
    expect(() => settleMedals(MOUNTAIN_MEDALS, null)).toThrow();
  });

  it('does not count a shared run as one of the ghosts to beat', () => {
    const racers = [racer('player', finish(300)), ...ghosts, racer('rival', finish(100))];
    expect(awardMedals(GHOST_MEDALS, racers)).toEqual(['valley', 'sgd', 'all']);
  });

  it('has three different medals on every level, starting with the valley', () => {
    for (const { medals } of gameLevels) {
      expect(new Set(medals.map(({ id }) => id)).size).toBe(3);
      expect(medals[0].goal.kind).toBe('valley');
    }
  });
});
