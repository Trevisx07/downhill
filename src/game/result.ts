import type { Racer, RacerId } from '../core/race/racer';
import type { LossHistory } from './loss-history';
import type { Trouble } from './progress-monitor';
import type { BestResult } from './save-data';
import { orderRacers } from './standings';

/** What happened to the player, with the numbers that explain it. */
export type Verdict =
  | { readonly kind: 'win'; readonly steps: number; readonly lead: Gap | null }
  | { readonly kind: 'beaten'; readonly steps: number; readonly behind: Gap }
  /** `load` is the highest grip load just before the end. */
  | { readonly kind: 'escaped'; readonly steps: number; readonly load: number }
  | { readonly kind: 'dip'; readonly loss: number }
  | { readonly kind: 'restless'; readonly loss: number }
  | { readonly kind: 'slow'; readonly loss: number }
  /** The player ended the race while still getting somewhere. */
  | { readonly kind: 'unfinished'; readonly loss: number };

interface Gap {
  readonly racer: RacerId;
  readonly steps: number;
}

export interface RaceResult {
  readonly order: readonly Racer[];
  /** The ids of the medals this race won. */
  readonly medals: readonly string[];
  readonly verdict: Verdict;
  readonly history: LossHistory;
  readonly stepLimit: number;
  readonly targetLoss: number;
  /** The best result on this level, including this race. Null if it was only watched. */
  readonly best: BestResult | null;
  readonly isNewBest: boolean;
  readonly links: ShareLinks;
}

/** The parts of a web address that open this race again. */
export interface ShareLinks {
  readonly challenge: string;
  /** Null when the run has too many changes for a link. */
  readonly run: string | null;
}

export function describeRun(
  racers: readonly Racer[],
  trouble: Trouble | null,
  recentLoad: number,
  isTimeUp: boolean,
): Verdict {
  const order = orderRacers(racers);
  const place = order.findIndex(({ id }) => id === 'player');
  const { status, steps, loss } = order[place];

  if (status === 'escaped') return { kind: 'escaped', steps, load: recentLoad };
  if (status === 'converged') {
    if (place > 0) return { kind: 'beaten', steps, behind: findGap(order[0], steps) };
    const [, second] = order;
    return {
      kind: 'win',
      steps,
      lead: second.status === 'converged' ? findGap(second, steps) : null,
    };
  }
  if (trouble === 'dip') return { kind: 'dip', loss };
  if (trouble === 'restless' || trouble === 'slipping') return { kind: 'restless', loss };
  return { kind: trouble === 'slow' || isTimeUp ? 'slow' : 'unfinished', loss };
}

function findGap({ id, steps }: Racer, playerSteps: number): Gap {
  return { racer: id, steps: Math.abs(steps - playerSteps) };
}
