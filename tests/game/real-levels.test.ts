import { describe, expect, it } from 'vitest';
import type { GameAction } from '../../src/game/game';
import { createGame, startRace } from './game-setup';
import { getLevel } from './helpers';

describe('real levels', () => {
  const moons = getLevel('moons');
  const choose: GameAction[] = [{ type: 'play' }, { type: 'choose', level: moons }];

  it('builds first, then briefs, and remembers the mountain', () => {
    const { game, builder, log, send } = createGame();
    send(...choose);
    expect(game.state.screen).toBe('building');
    expect(game.live).toBeNull();
    expect(game.buildStatus).toMatchObject({ share: 0 });
    builder.last.listener.onEvent({
      kind: 'ground',
      ground: { size: 2, heights: new Float32Array(4) },
    });
    expect(log.grounds.at(-1)).toBe(true);
    builder.last.finish();
    expect(game.state.screen).toBe('briefing');
    expect(game.buildStatus).toBeNull();
    send({ type: 'back' }, { type: 'choose', level: moons });
    expect(game.state.screen).toBe('briefing');
    expect(builder.orders).toHaveLength(1);
  });

  it('cancels a build when the player leaves, and starts a fresh one later', () => {
    const { game, builder, send } = createGame();
    send(...choose, { type: 'back' });
    expect(game.state.screen).toBe('levels');
    expect(builder.last.isCancelled).toBe(true);
    send({ type: 'choose', level: getLevel('circles') }, { type: 'back' });
    send({ type: 'choose', level: moons });
    expect(builder.orders.map(({ isCancelled }) => isCancelled)).toEqual([true, true, false]);
  });

  it('offers a retry after a crash, and another map when a seed has no good one', () => {
    const { game, builder, send } = createGame();
    send(...choose);
    const { seed } = builder.last;
    builder.last.listener.onFail('buildFailed');
    expect(game.state).toMatchObject({ screen: 'problem', problem: 'buildFailed' });
    send({ type: 'retry' });
    expect(builder.last.seed).toBe(seed);
    builder.last.listener.onFail('noFairMap');
    send({ type: 'retry' });
    expect(builder.last.seed).not.toBe(seed);
    builder.last.finish();
    expect(game.state.screen).toBe('briefing');
  });

  it('makes a new mountain from a new seed, and only on real levels', () => {
    const { game, builder, send } = createGame();
    send(...choose);
    builder.last.finish();
    send({ type: 'newMountain' });
    expect(game.state.screen).toBe('building');
    expect(builder.orders[1].seed).not.toBe(builder.orders[0].seed);
    const formula = startRace('himmelblau');
    formula.send({ type: 'back' }, { type: 'choose', level: getLevel('himmelblau') });
    formula.send({ type: 'newMountain' });
    expect(formula.game.state.screen).toBe('briefing');
  });

  it('shows the network at the ball', () => {
    const { builder, send, wait, readLive } = createGame();
    send(...choose);
    builder.last.finish();
    send({ type: 'start' }, { type: 'skipIntro' });
    const before = readLive().paintNetwork?.();
    wait(2);
    const after = readLive().paintNetwork?.();
    expect(before?.dataset.size).toBe(256);
    expect(before?.accuracy).toBeLessThan(1);
    expect(after?.chances).not.toEqual(before?.chances);
  });
});
