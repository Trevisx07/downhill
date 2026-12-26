import { describe, expect, it } from 'vitest';
import { GHOST_MEDALS, awardMedals } from '../../src/game/medals';
import { orderRacers } from '../../src/game/standings';
import { createTestRacer as racer } from './helpers';

const ids = (racers: ReturnType<typeof orderRacers>) => racers.map(({ id }) => id);

describe('order', () => {
  it('puts finishers first by steps, then unfinished by loss, then escaped', () => {
    const racers = [
      racer('player', { status: 'escaped', steps: 900, loss: 0 }),
      racer('sgd', { status: 'running', steps: 1200, loss: 0.2 }),
      racer('momentum', { status: 'converged', steps: 800, loss: 0.04 }),
      racer('adam', { status: 'converged', steps: 400, loss: 0.05 }),
    ];
    expect(ids(orderRacers(racers))).toEqual(['adam', 'momentum', 'sgd', 'player']);
  });

  it('orders unfinished racers by true loss', () => {
    const racers = [
      racer('player', { loss: 3 }),
      racer('sgd', { loss: 5 }),
      racer('adam', { loss: 1 }),
    ];
    expect(ids(orderRacers(racers))).toEqual(['adam', 'player', 'sgd']);
  });

  it('gives a tie to the ghost', () => {
    const tied = { status: 'converged', steps: 500 } as const;
    const racers = [racer('player', tied), racer('sgd', tied)];
    expect(ids(orderRacers(racers))).toEqual(['sgd', 'player']);
    expect(awardMedals(GHOST_MEDALS, racers)).toEqual(['valley']);
  });
});
