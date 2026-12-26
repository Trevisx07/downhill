import type { BuildStage } from '../game/build-status';
import type { ControlName } from '../game/controls';
import type { Problem } from '../game/flow';
import type { GripZone } from '../game/grip-gauge';
import type { Trail } from '../game/levels';
import type { MedalGoal } from '../game/medals';
import type { Trouble } from '../game/progress-monitor';
import type { Verdict } from '../game/result';
import type { BestResult } from '../game/save-data';
import type { Racer, RacerId } from '../game/standings';

/** Every word of the interface, apart from the level texts in src/game/levels.ts. */
export const text = {
  title: {
    name: 'Downhill',
    pitch:
      'Get the gold ball to a flag before three rivals do. You cannot push it. You tune how it steps downhill, which is how neural networks learn.',
    play: 'Play',
  },
  levels: { heading: 'Pick a trail', back: 'Title', notPlayed: 'Not played yet' },
  briefing: {
    start: 'Start',
    back: 'All levels',
    medals: 'Three medals to win',
    newMountain: 'New mountain',
    sameLuck: 'From a shared link. Everyone who opens it gets this map and the same luck.',
  },
  build: {
    explain:
      'A real network learns to tell two kinds of points apart. The ground is how wrong it gets when its weights move.',
    progress: 'Building the mountain',
    retry: 'The last map was not a fair race, so this is another one.',
    cancel: 'Cancel',
  },
  network: {
    heading: 'What the network sees',
    picture: 'The dataset, on top of the answer the network gives at every place',
    accuracy: 'of the points are on the right side.',
    question: 'What am I looking at?',
    answer:
      'The dots are the data. The colour behind them is what the network answers with the weights at your ball. The ground is a flat 2D slice through a space of 337 weights, and the real surface has many more directions.',
  },
  shared: {
    explain: 'Watch the run, or race against it as one more ghost.',
    race: 'Race it',
    watch: 'Watch',
    watchAgain: 'Watch again',
    ended: 'The run ended here',
  },
  share: {
    heading: 'Share this race',
    run: 'Copy my run',
    challenge: 'Copy challenge link',
    runCopied: 'Copied. Whoever opens it can watch your run or race it.',
    challengeCopied: 'Copied. Whoever opens it gets this map and the same luck.',
    blocked: 'The browser did not allow copying. Copy the link from here:',
    tooLong:
      'Your run has too many slider changes for a link, so only the challenge can be shared.',
    field: 'Link to this race',
  },
  race: {
    controls: 'Your settings',
    race: 'Race',
    loss: 'Loss',
    step: 'Step',
    standings: 'Race order',
    pause: 'Pause',
    restart: 'Restart',
    end: 'End race',
    follow: 'Follow',
    map: 'Map',
    skip: 'Skip',
    offMap: 'Off the map',
    valley: 'Valley',
    rivals: 'The white balls are SGD, Momentum and Adam, the usual ways to train a network.',
    firstMove: 'Raise the learning rate to go faster.',
    replay: 'A shared run. The sliders show what was done.',
  },
  pause: { heading: 'Paused', resume: 'Resume', levels: 'All levels' },
  result: {
    medals: 'Medals',
    order: 'Final order',
    chart: 'Loss over the race, on a log scale',
    retry: 'Try again',
    next: 'Next level',
    levels: 'All levels',
    noBest: 'No best result here yet',
    notWon: 'not won',
    won: 'won',
    onlyFinishers: 'Every medal needs you to reach the valley first.',
  },
  grip: { name: 'Grip', help: 'An estimate for the ground under the ball.' },
  announce: { start: 'The race has started.' },
  sound: { on: 'Sound: on', off: 'Sound: off' },
  loading: 'Loading the 3D map',
  reload: 'Reload',
  stats: 'Speed of the page',
} as const;

export const controlText: Readonly<Record<ControlName, { name: string; help: string }>> = {
  learningRate: { name: 'Learning rate', help: 'How far the ball moves on each step.' },
  momentum: { name: 'Momentum', help: 'How much speed it keeps between steps.' },
  batchSize: { name: 'Batch size', help: 'Small shakes the ball, large steadies it.' },
};

export const gripText: Readonly<Record<GripZone, string>> = {
  calm: 'Calm',
  near: 'Near the limit',
  slipping: 'Slipping',
  offMap: 'Off the map',
};

export const trailText: Readonly<Record<Trail, string>> = {
  green: 'Green circle, easiest',
  blue: 'Blue square, harder',
  black: 'Black diamond, hardest',
};

export const buildText: Readonly<Record<BuildStage, string>> = {
  training: 'Training the network',
  survey: 'Measuring the ground around it',
  test: 'Trying the map in a few races',
  detail: 'Adding the fine detail',
};

/** `retry` names the button that opens whatever still works. */
export const problemText: Readonly<
  Record<Problem, { heading: string; sentence: string; retry: string }>
> = {
  damagedLink: {
    heading: 'This link is damaged',
    sentence:
      'A part of it is missing or has changed on the way. Ask for it again, or pick a level.',
    retry: '',
  },
  otherVersion: {
    heading: 'This link is from another version',
    sentence:
      'The game has changed since the link was made, so its race cannot be repeated exactly. You can still play the level.',
    retry: 'Play the level',
  },
  mismatch: {
    heading: 'This run does not match',
    sentence:
      'We repeated it step by step, and it did not end the way the link says. You can still race on the same map.',
    retry: 'Play the level',
  },
  noFairMap: {
    heading: 'No good mountain here',
    sentence: 'We tried several maps from this seed, and none of them made a fair race.',
    retry: 'Try another one',
  },
  buildFailed: {
    heading: 'The mountain was not finished',
    sentence: 'Something went wrong while it was being built. Your results are safe.',
    retry: 'Try again',
  },
};

/** Why there is no 3D view. */
export type Failure = 'noGraphics' | 'graphicsLost';

export const failureText: Readonly<Record<Failure, { heading: string; sentence: string }>> = {
  noGraphics: {
    heading: 'The map could not open',
    sentence:
      'The 3D view did not start. Check your connection and that your browser is up to date with hardware acceleration on, then reload.',
  },
  graphicsLost: {
    heading: 'The view stopped',
    sentence: 'The graphics card was reset. Your results are safe, so just reload the page.',
  },
};

export type RacerNames = Readonly<Record<RacerId, string>>;

const racerText: RacerNames = {
  player: 'You',
  sgd: 'SGD',
  momentum: 'Momentum',
  adam: 'Adam',
  rival: 'Shared run',
};

/** In a replay, the first racer is not the person who watches. */
export function nameRacers(isWatching: boolean): RacerNames {
  return isWatching ? { ...racerText, player: racerText.rival } : racerText;
}

export function describeGoal(goal: MedalGoal): string {
  switch (goal.kind) {
    case 'valley':
      return 'Reach the valley';
    case 'beatGhost':
      return `Beat ${racerText[goal.ghost]}`;
    case 'beatAll':
      return 'Beat all three';
    case 'par':
      return `Under ${goal.steps} steps`;
  }
}

export const hintText: Readonly<Record<Trouble, string>> = {
  dip: 'You are stuck in a local dip. Lower the batch size to shake loose.',
  slipping: 'Your steps are too big to settle. Lower the learning rate.',
  restless: 'The ball is bouncing around. Close to a flag, raise the batch size to settle.',
  slow: 'You are barely moving. Raise the learning rate or the momentum.',
};

/** What to do in a race, in one line. */
export function describeAim(flags: number): string {
  return `Get the gold ball to ${flags === 1 ? 'the' : 'a'} flag first.`;
}

export function formatLoss(loss: number): string {
  if (loss >= 100) return loss.toFixed(0);
  if (loss >= 1) return loss.toFixed(2);
  return loss.toFixed(4);
}

export function formatShare(share: number): string {
  return `${Math.round(100 * share)}%`;
}

export function describeTraining(step: number, loss: number, accuracy: number): string {
  return `Training step ${step}, loss ${formatLoss(loss)}, ${formatShare(accuracy)} right`;
}

export function formatControl(name: ControlName, value: number): string {
  switch (name) {
    case 'learningRate':
      return value.toFixed(Math.max(2, 1 - Math.floor(Math.log10(value))));
    case 'momentum':
      return value.toFixed(2);
    case 'batchSize':
      return String(value);
  }
}

/** Where a racer stands: its finish, its loss or its fall. */
export function describeRacer({ status, steps, loss }: Racer): string {
  if (status === 'converged') return `${steps} steps`;
  return status === 'escaped' ? text.race.offMap : formatLoss(loss);
}

export function describeNewBest(best: BestResult): string {
  return `New best: ${best.steps === null ? `loss ${formatLoss(best.loss ?? 0)}` : `${best.steps} steps`}`;
}

/** `none` is what to say when there is nothing to show yet. */
export function describeBest(best: BestResult | null | undefined, none: string): string {
  if (best?.steps != null) return `Best ${best.steps} steps`;
  if (best?.loss != null) return `Lowest loss ${formatLoss(best.loss)}`;
  return none;
}

/** The few words shown over the map when the player is done. */
export function describeFinish({ status }: Racer, isWatching: boolean): string {
  if (status === 'converged') return 'Valley reached';
  if (status === 'escaped') return 'Off the map';
  return isWatching ? text.shared.ended : 'Time is up';
}

/** How a shared run ended, before and after watching it. */
export function describeSharedRun({ status, steps, loss }: Racer): string {
  if (status === 'converged') return `It reached the valley in ${steps} steps.`;
  if (status === 'escaped') return `It slid off the map at step ${steps}.`;
  return `It ended after ${steps} steps, at a loss of ${formatLoss(loss)}.`;
}

export function announceFinish(player: Racer, isWatching: boolean): string {
  if (isWatching) return describeSharedRun(player);
  if (player.status === 'converged') return `You reached the valley in ${player.steps} steps.`;
  if (player.status === 'escaped') return `You slid off the map at step ${player.steps}.`;
  return `Time is up. Your loss is ${formatLoss(player.loss)}.`;
}

function nameInSentence(racer: RacerId): string {
  return racer === 'rival' ? 'the shared run' : racerText[racer];
}

export function describeVerdict(verdict: Verdict): { heading: string; sentence: string } {
  switch (verdict.kind) {
    case 'win':
      return {
        heading: 'First to the valley',
        sentence: verdict.lead
          ? `You got there in ${verdict.steps} steps, ${verdict.lead.steps} ahead of ${nameInSentence(verdict.lead.racer)}.`
          : `You got there in ${verdict.steps} steps, and nobody else made it at all.`,
      };
    case 'beaten': {
      const { racer, steps } = verdict.behind;
      return {
        heading: 'You reached the valley',
        sentence:
          steps === 0
            ? `It took you ${verdict.steps} steps, a tie with ${nameInSentence(racer)}, and ties go to the ghost.`
            : `It took you ${verdict.steps} steps, but ${nameInSentence(racer)} was there ${steps} sooner.`,
      };
    }
    case 'escaped':
      return {
        heading: 'Off the map',
        sentence:
          verdict.load > 1
            ? `You slid off at step ${verdict.steps}, with a learning rate up to ${verdict.load.toFixed(1)} times what the slope could hold.`
            : `You slid off at step ${verdict.steps}, thrown by noise and speed more than by the slope.`,
      };
    case 'dip':
      return {
        heading: 'Stuck in a dip',
        sentence: `You came to rest in a local dip at a loss of ${formatLoss(verdict.loss)}, and nothing shook you out of it.`,
      };
    case 'restless':
      return {
        heading: 'Never settled',
        sentence: `You kept bouncing around and were at a loss of ${formatLoss(verdict.loss)} when the race ended.`,
      };
    case 'slow':
      return {
        heading: 'Too slow',
        sentence: `You were still creeping along at a loss of ${formatLoss(verdict.loss)} when the race ended.`,
      };
    case 'unfinished':
      return {
        heading: 'Not there yet',
        sentence: `You were still on your way at a loss of ${formatLoss(verdict.loss)} when you ended the race.`,
      };
  }
}
