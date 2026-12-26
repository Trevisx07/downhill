import { Game, type GameAction, type LiveRace } from '../../src/game/game';
import type { BuildListener, MountainBuilder } from '../../src/game/mountain-builder';
import type { RaceResult } from '../../src/game/result';
import type { SaveStore } from '../../src/game/save-data';
import { createQuickMountain, getLevel } from './helpers';

export const FRAME = 1 / 60;

interface Order {
  readonly seed: number;
  readonly listener: BuildListener;
  readonly finish: () => void;
  isCancelled: boolean;
}

/** Waits for the test to finish, fail or ignore a build. */
class ManualBuilder implements MountainBuilder {
  readonly orders: Order[] = [];

  build(...[recipe, seed, listener]: Parameters<MountainBuilder['build']>): () => void {
    const order: Order = {
      seed,
      listener,
      isCancelled: false,
      finish: () => {
        listener.onDone(createQuickMountain(recipe, seed));
      },
    };
    this.orders.push(order);
    return () => {
      order.isCancelled = true;
    };
  }

  get last(): Order {
    const order = this.orders.at(-1);
    if (!order) throw new Error('Nothing was built');
    return order;
  }
}

export function createGame(store: SaveStore | null = null) {
  let seed = 100;
  const builder = new ManualBuilder();
  const log = { screens: [] as string[], loads: 0, steps: 0, grounds: [] as boolean[] };
  const game = new Game(
    {
      onStateChange: ({ screen }) => log.screens.push(screen),
      onRaceLoaded: () => log.loads++,
      onGroundFound: (ground) => log.grounds.push(ground !== null),
      onStep: () => log.steps++,
      onSaveChange: () => undefined,
    },
    { store, builder, pickSeed: () => seed++ },
  );
  game.start();
  const send = (...actions: GameAction[]) => {
    actions.forEach((action) => {
      game.send(action);
    });
  };
  const wait = (seconds: number) => {
    for (let time = 0; time < seconds; time += FRAME) game.advance(FRAME, true);
  };
  const readLive = (): LiveRace => {
    if (!game.live) throw new Error('There is no race');
    return game.live;
  };
  const readResult = (): RaceResult => {
    if (game.state.screen !== 'result') throw new Error(`Still at ${game.state.screen}`);
    return game.state.result;
  };
  return { game, builder, log, send, wait, readLive, readResult };
}

export function startRace(id: string, store?: SaveStore) {
  const setup = createGame(store);
  setup.send({ type: 'play' }, { type: 'choose', level: getLevel(id) }, { type: 'start' });
  return setup;
}
