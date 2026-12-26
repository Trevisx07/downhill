import { describe, expect, it } from 'vitest';
import {
  SAVE_KEY,
  SAVE_VERSION,
  type SaveData,
  type SaveStore,
  loadSave,
  updateBest,
  writeSave,
} from '../../src/game/save-data';
import { createTestRacer as racer, getLevel } from './helpers';

const empty: SaveData = { camera: 'follow', isSoundOn: false, lastLevel: null, best: {} };

function createStore(text: string | null = null): SaveStore & { text: string | null } {
  return {
    text,
    getItem(key) {
      return key === SAVE_KEY ? this.text : null;
    },
    setItem(_key, value) {
      this.text = value;
    },
  };
}

const blocked: SaveStore = {
  getItem: () => {
    throw new Error('blocked');
  },
  setItem: () => {
    throw new Error('blocked');
  },
};

describe('saving', () => {
  it('brings back what was saved', () => {
    const save: SaveData = {
      camera: 'map',
      isSoundOn: true,
      lastLevel: 'rastrigin',
      best: { rastrigin: { steps: 412, loss: 0.02, medals: ['valley', 'par'] } },
    };
    const store = createStore();
    writeSave(store, save);
    expect(loadSave(store)).toEqual(save);
  });

  it.each([
    null,
    '',
    '{"version":1,"best"',
    '[]',
    '7',
    '"text"',
    JSON.stringify({ version: SAVE_VERSION + 1, camera: 'map' }),
  ])('starts fresh from %j', (text) => {
    expect(loadSave(createStore(text))).toEqual(empty);
  });

  it('keeps the good parts of damaged data', () => {
    const damaged = {
      version: SAVE_VERSION,
      camera: 'sideways',
      isSoundOn: 'loud',
      lastLevel: 5,
      best: {
        himmelblau: { steps: -3, loss: 'low', medals: ['valley', 'platinum', 4] },
        rosenbrock: 'gone',
        rastrigin: { steps: 300.5, loss: 1.5, medals: 'all' },
        atlantis: { steps: 3, loss: 0, medals: [] },
      },
    };
    expect(loadSave(createStore(JSON.stringify(damaged)))).toEqual({
      ...empty,
      best: {
        himmelblau: { steps: null, loss: null, medals: ['valley'] },
        rosenbrock: { steps: null, loss: null, medals: [] },
        rastrigin: { steps: null, loss: 1.5, medals: [] },
      },
    });
  });

  it('works without storage, and when storage throws', () => {
    for (const store of [null, blocked]) {
      expect(loadSave(store)).toEqual(empty);
      expect(() => {
        writeSave(store, empty);
      }).not.toThrow();
    }
  });
});

describe('progress from version 1, when every level had the same medals', () => {
  const load = (best: object) =>
    loadSave(
      createStore(JSON.stringify({ version: 1, camera: 'map', lastLevel: 'rosenbrock', best })),
    );
  const all = ['valley', 'sgd', 'all'];

  it('keeps settings, results and every medal that still exists', () => {
    expect(
      load({
        himmelblau: { steps: 300, loss: 0.01, medals: all },
        rosenbrock: { steps: 900, loss: 0.02, medals: all },
        rastrigin: { steps: null, loss: 2.1, medals: [] },
      }),
    ).toEqual({
      camera: 'map',
      isSoundOn: false,
      lastLevel: 'rosenbrock',
      best: {
        himmelblau: { steps: 300, loss: 0.01, medals: all },
        rosenbrock: { steps: 900, loss: 0.02, medals: ['valley', 'all'] },
        rastrigin: { steps: null, loss: 2.1, medals: [] },
      },
    });
  });

  it('gives the new par medals to best runs that earned them', () => {
    const { best } = load({
      rosenbrock: { steps: 200, loss: 0.02, medals: all },
      rastrigin: { steps: 500, loss: 0.02, medals: ['valley'] },
    });
    expect(best.rosenbrock?.medals).toEqual(['valley', 'all', 'par']);
    expect(best.rastrigin?.medals).toEqual(['valley', 'par']);
  });

  it('is saved in the new version, and reads the same again', () => {
    const save = load({ rastrigin: { steps: 300, loss: 0.02, medals: all } });
    const store = createStore();
    writeSave(store, save);
    expect(JSON.parse(store.text ?? '')).toMatchObject({ version: SAVE_VERSION });
    expect(loadSave(store)).toEqual(save);
    expect(save.best.rastrigin?.medals).toEqual(getLevel('rastrigin').medals.map(({ id }) => id));
  });

  it('does not repeat the gift for data of this version', () => {
    const text = JSON.stringify({
      version: SAVE_VERSION,
      best: { rosenbrock: { steps: 200, loss: 0.02, medals: ['valley'] } },
    });
    expect(loadSave(createStore(text)).best.rosenbrock?.medals).toEqual(['valley']);
  });
});

describe('progress from version 2, when real levels had a medal for beating SGD', () => {
  it('keeps the results and the medals that still exist, and starts without sound', () => {
    const text = JSON.stringify({
      version: 2,
      camera: 'map',
      lastLevel: 'moons',
      best: { moons: { steps: 200, loss: 0.02, medals: ['valley', 'sgd', 'all'] } },
    });
    // The old best was on a map that this version no longer makes, so it cannot earn par.
    expect(loadSave(createStore(text))).toEqual({
      camera: 'map',
      isSoundOn: false,
      lastLevel: 'moons',
      best: { moons: { steps: 200, loss: 0.02, medals: ['valley', 'all'] } },
    });
  });
});

describe('best result', () => {
  const finished = racer('player', { status: 'converged', steps: 500, loss: 0.04 });

  it('takes the first finish, then only faster ones', () => {
    const first = updateBest(undefined, finished, ['valley']);
    expect(first).toEqual({
      isNewBest: true,
      best: { steps: 500, loss: 0.04, medals: ['valley'] },
    });
    expect(updateBest(first.best, { ...finished, steps: 600 }, []).isNewBest).toBe(false);
    expect(updateBest(first.best, { ...finished, steps: 400 }, []).best.steps).toBe(400);
  });

  it('compares losses until the valley has been reached', () => {
    const { best } = updateBest(undefined, racer('player', { loss: 8 }), []);
    expect(best).toEqual({ steps: null, loss: 8, medals: [] });
    expect(updateBest(best, racer('player', { loss: 4 }), []).isNewBest).toBe(true);
    expect(updateBest(best, finished, []).isNewBest).toBe(true);
    const done = updateBest(best, finished, []).best;
    expect(updateBest(done, racer('player', { loss: 0.001 }), []).isNewBest).toBe(false);
  });

  it('never counts an escape, and never loses a medal', () => {
    const before = { steps: null, loss: 8, medals: ['valley', 'all'] } as const;
    const escaped = racer('player', { status: 'escaped', loss: 1 });
    expect(updateBest(before, escaped, ['sgd'])).toEqual({
      isNewBest: false,
      best: { steps: null, loss: 8, medals: ['valley', 'all', 'sgd'] },
    });
  });
});
