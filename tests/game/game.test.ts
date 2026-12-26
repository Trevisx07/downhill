import { describe, expect, it } from 'vitest';
import type { SaveStore } from '../../src/game/save-data';
import { FRAME, createGame, startRace } from './game-setup';

function createStore(): SaveStore {
  let text: string | null = null;
  return {
    getItem: () => text,
    setItem: (_key, value) => {
      text = value;
    },
  };
}

describe('Game', () => {
  it('counts down before the race moves', () => {
    const { readLive, log, wait, send } = startRace('himmelblau');
    wait(1.5);
    expect(log.steps).toBe(0);
    send({ type: 'skipIntro' });
    wait(0.5);
    expect(log.steps).toBeGreaterThan(20);
    expect(readLive().step).toBe(log.steps);
  });

  it('waits for the map, also after a restart', () => {
    const { game, log, send } = startRace('himmelblau');
    const waitWithoutMap = () => {
      for (let time = 0; time < 5; time += FRAME) game.advance(FRAME, false);
    };
    waitWithoutMap();
    send({ type: 'restart' });
    waitWithoutMap();
    expect(log.steps).toBe(0);
  });

  it('keeps what another tab has saved', () => {
    const store = createStore();
    const other = createGame(store);
    const { wait, send } = startRace('himmelblau', store);
    send({ type: 'skipIntro' }, { type: 'move', control: 'learningRate', position: 0.5 });
    wait(12);
    other.send({ type: 'switchSound' });
    const { save } = createGame(store).game;
    expect(save.isSoundOn).toBe(true);
    expect(save.best.himmelblau?.medals).toEqual(['valley', 'sgd', 'all']);
  });

  it('stands still while paused', () => {
    const { log, wait, send } = startRace('himmelblau');
    send({ type: 'skipIntro' });
    wait(0.5);
    send({ type: 'pause' });
    const { steps } = log;
    wait(2);
    expect(log.steps).toBe(steps);
    send({ type: 'resume' });
    wait(0.5);
    expect(log.steps).toBeGreaterThan(steps);
  });

  it('starts over with the level defaults and a new seed', () => {
    const { wait, send, readLive, readResult } = startRace('himmelblau');
    const readSeed = () => {
      send({ type: 'endRace' });
      return readResult().links.challenge;
    };
    send({ type: 'skipIntro' });
    const { settings } = readLive();
    send({ type: 'nudge', control: 'learningRate', direction: 1 });
    wait(1);
    expect(readLive().settings).not.toEqual(settings);
    send({ type: 'restart' });
    expect(readLive().settings).toEqual(settings);
    expect(readLive().step).toBe(0);
    send({ type: 'skipIntro' });
    const first = readSeed();
    send({ type: 'restart' }, { type: 'skipIntro' });
    expect(readSeed()).not.toBe(first);
  });

  it('plays to a result, gives the ghosts their full race, and saves the best', () => {
    const store = createStore();
    const { wait, send, readResult } = startRace('himmelblau', store);
    send({ type: 'skipIntro' }, { type: 'move', control: 'learningRate', position: 0.5 });
    wait(12);
    const result = readResult();
    expect(result.verdict.kind).toBe('win');
    expect(result.medals).toEqual(['valley', 'sgd', 'all']);
    expect(result.order.every(({ status }) => status === 'converged')).toBe(true);
    expect(result.isNewBest).toBe(true);
    const { steps } = result.order[0];
    expect(createGame(store).game.save.best.himmelblau?.steps).toBe(steps);
  });

  it('lets the player end early, compared with the ghosts as they stand', () => {
    const { game, wait, send, readLive, readResult } = startRace('rastrigin');
    send({ type: 'endRace' });
    expect(game.state.screen).toBe('racing');
    send({ type: 'skipIntro' });
    wait(7);
    expect(readLive().hint).toBe('dip');
    send({ type: 'pause' }, { type: 'endRace' });
    const result = readResult();
    expect(result.verdict.kind).toBe('dip');
    expect(result.medals).toEqual([]);
    expect(result.history.of(1).length).toBe(result.history.of(0).length);
  });

  it('explains an escape with the grip load that caused it', () => {
    const { wait, send, readLive, readResult } = startRace('rosenbrock');
    send({ type: 'skipIntro' }, { type: 'move', control: 'learningRate', position: 1 });
    while (readLive().player.status === 'running') wait(FRAME);
    expect(readLive().grip.zone).toBe('offMap');
    wait(5);
    const result = readResult();
    expect(result.verdict).toMatchObject({ kind: 'escaped' });
    if (result.verdict.kind === 'escaped') {
      expect(result.verdict.load).toBeGreaterThan(1);
    }
  });

  it('can end a race that was paused while the ball was still falling', () => {
    const { game, wait, send, readLive } = startRace('rosenbrock');
    send({ type: 'skipIntro' }, { type: 'move', control: 'learningRate', position: 1 });
    while (readLive().player.status === 'running') wait(FRAME);
    send({ type: 'pause' }, { type: 'endRace' });
    expect(game.state.screen).toBe('result');
  });

  it('ignores the controls outside a race', () => {
    const { readLive, send } = createGame();
    const before = readLive().settings;
    send({ type: 'nudge', control: 'momentum', direction: 1 });
    expect(readLive().settings).toBe(before);
  });
});
