import type { Racer, RacerStatus } from '../core/race/racer';

// The interface may not import from src/core, so the rules pass these on.
export type { Racer, RacerId } from '../core/race/racer';

/** Best first: finishers, then racers still on the map, then those who fell off it. */
const STATUS_RANK: Readonly<Record<RacerStatus, number>> = { converged: 0, running: 1, escaped: 2 };

/** A tie goes to a ghost, so that beating one always means being strictly better. */
export function orderRacers(racers: readonly Racer[]): Racer[] {
  return racers.toSorted(
    (a, b) => compare(a, b) || Number(a.id === 'player') - Number(b.id === 'player'),
  );
}

function compare(a: Racer, b: Racer): number {
  if (a.status !== b.status) return STATUS_RANK[a.status] - STATUS_RANK[b.status];
  switch (a.status) {
    case 'converged':
      return a.steps - b.steps;
    case 'running':
      return a.loss - b.loss;
    case 'escaped':
      return b.steps - a.steps;
  }
}
