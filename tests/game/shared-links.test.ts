import { describe, expect, it } from 'vitest';
import { hashResult } from '../../src/core/race/race';
import { encodeRun } from '../../src/game/links';
import { createGame, startRace } from './game-setup';
import { getLevel } from './helpers';

describe('shared links', () => {
  /** Plays a run on Two Moons and returns its links. */
  function shareRun() {
    const { builder, send, wait, readResult } = createGame();
    send({ type: 'play' }, { type: 'choose', level: getLevel('moons') });
    builder.last.finish();
    send({ type: 'start' }, { type: 'skipIntro' });
    send({ type: 'move', control: 'learningRate', position: 0.5 });
    wait(1);
    send({ type: 'nudge', control: 'batchSize', direction: 1 });
    wait(60);
    const result = readResult();
    if (!result.links.run) throw new Error('The run does not fit');
    const player = result.order.find(({ id }) => id === 'player');
    return { ...result.links, run: result.links.run, player };
  }
  const shared = shareRun();

  function openRun(hash: string) {
    const setup = createGame();
    expect(setup.game.openLink(hash)).toBe(true);
    setup.builder.last.finish();
    return setup;
  }

  it('keeps the seed of a challenge on every try', () => {
    const { send, readResult, wait } = openRun(shared.challenge);
    for (const start of ['start', 'restart'] as const) {
      send({ type: start }, { type: 'skipIntro' });
      wait(0.5);
      send({ type: 'endRace' });
      expect(readResult().links.challenge).toBe(shared.challenge);
    }
  });

  it('can share a race that was ended at once', () => {
    const { send, readResult } = startRace('rosenbrock');
    send({ type: 'skipIntro' }, { type: 'endRace' });
    const { game } = createGame();
    game.openLink(readResult().links.run ?? '');
    expect(game.state.screen).toBe('shared');
  });

  it('watches a run to exactly the same end, without medals or records', () => {
    const { game, send, wait, readLive, readResult } = openRun(shared.run);
    expect(game.state.screen).toBe('shared');
    send({ type: 'watch' }, { type: 'skipIntro' });
    const before = readLive().settings;
    send({ type: 'nudge', control: 'momentum', direction: -1 });
    wait(0.5);
    expect(readLive().settings.momentum).toBe(before.momentum);
    wait(60);
    const result = readResult();
    expect(result.order.find(({ id }) => id === 'player')).toEqual(shared.player);
    expect(result.links.run).toBe(shared.run);
    expect(result).toMatchObject({ medals: [], best: null, isNewBest: false });
    expect(game.save.best).toEqual({});
  });

  it('skips to the end of a run that is being watched', () => {
    const { send, wait, readResult } = openRun(shared.run);
    send({ type: 'watch' }, { type: 'skipIntro' });
    wait(0.3);
    send({ type: 'endRace' });
    expect(readResult().order.find(({ id }) => id === 'player')).toEqual(shared.player);
  });

  it('races a run as one more ghost that goes the same way', () => {
    const { game, send, wait, readLive, readResult } = openRun(shared.run);
    send({ type: 'raceShared' }, { type: 'skipIntro' });
    expect(readLive().order).toHaveLength(5);
    send({ type: 'move', control: 'learningRate', position: 0.45 });
    wait(60);
    const rival = readResult().order.find(({ id }) => id === 'rival');
    expect(rival).toEqual({ ...shared.player, id: 'rival' });
    expect(game.save.best.moons).toBeDefined();
  });

  it('does not show a run that ends another way, and offers its map instead', () => {
    const { game, builder } = openRun(shared.run);
    if (game.state.screen !== 'shared') throw new Error('It should open');
    const { plan, shared: original } = game.state;
    const { level, race, mountain } = plan.course;
    const challenge = { level, mapSeed: mountain?.seed ?? 0, raceSeed: plan.seed ?? 0 };
    const forged = encodeRun(
      challenge,
      race,
      original.run,
      (hashResult(original.end) + 1) % 2 ** 32,
    );
    game.openLink(forged ?? '');
    expect(game.state).toMatchObject({ screen: 'problem', problem: 'mismatch' });
    game.send({ type: 'retry' });
    expect(game.state.screen).toBe('briefing');
    expect(builder.orders).toHaveLength(1);
  });

  it('explains damaged links and stays usable', () => {
    const { game, builder, send } = createGame();
    expect(game.openLink('#top')).toBe(false);
    expect(game.openLink(shared.run.slice(0, -4))).toBe(true);
    expect(game.state).toMatchObject({ screen: 'problem', problem: 'damagedLink', retry: null });
    send({ type: 'retry' }, { type: 'allLevels' });
    expect(game.state.screen).toBe('levels');
    expect(builder.orders).toHaveLength(0);
  });

  it('opens a link in the middle of a race or of another build', () => {
    const { game, builder, send } = startRace('himmelblau');
    send({ type: 'skipIntro' });
    game.openLink(shared.challenge);
    expect(game.state.screen).toBe('building');
    game.openLink(shared.run);
    expect(builder.orders.map(({ isCancelled }) => isCancelled)).toEqual([true, false]);
    builder.last.finish();
    expect(game.state.screen).toBe('shared');
  });
});
