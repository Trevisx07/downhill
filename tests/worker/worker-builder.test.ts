import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BuildEvent, Mountain, Recipe } from '../../src/core/landscape/mountain';
import type { BuildListener } from '../../src/game/mountain-builder';
import { BuildServer } from '../../src/worker/build-server';
import type { BuildReply, BuildRequest } from '../../src/worker/protocol';
import { WorkerBuilder, type WorkerLike } from '../../src/worker/worker-builder';

const recipe: Recipe = { id: 'moons', name: 'Moons', dataset: 'moons', noise: 0.15, width: 3 };
const mountain = { seed: 1 } as Mountain;
const event: BuildEvent = { kind: 'test' };

/** Records what it is asked, and answers only when the test says so. */
class FakeWorker implements WorkerLike {
  onmessage: WorkerLike['onmessage'] = null;
  onerror: WorkerLike['onerror'] = null;
  onmessageerror: WorkerLike['onmessageerror'] = null;
  readonly requests: BuildRequest[] = [];
  isStopped = false;

  postMessage(request: BuildRequest): void {
    this.requests.push(request);
  }

  terminate(): void {
    this.isStopped = true;
  }

  reply(data: BuildReply): void {
    this.onmessage?.({ data } as MessageEvent<BuildReply>);
  }

  crash(): void {
    this.onerror?.({} as ErrorEvent);
  }
}

function createListener() {
  return {
    onEvent: vi.fn<BuildListener['onEvent']>(),
    onDone: vi.fn<BuildListener['onDone']>(),
    onFail: vi.fn<BuildListener['onFail']>(),
  };
}

function setUp() {
  const workers: FakeWorker[] = [];
  const builder = new WorkerBuilder(() => {
    const worker = new FakeWorker();
    workers.push(worker);
    return worker;
  });
  return { workers, builder };
}

describe('the page side', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('passes on progress and the result, and keeps its worker for the next build', () => {
    const { workers, builder } = setUp();
    const listener = createListener();
    builder.build(recipe, 1, listener);
    expect(workers[0].requests).toEqual([{ kind: 'build', id: 1, recipe, seed: 1 }]);
    workers[0].reply({ kind: 'events', id: 1, events: [event, event] });
    workers[0].reply({ kind: 'done', id: 1, mountain });
    expect(listener.onEvent).toHaveBeenCalledTimes(2);
    expect(listener.onDone).toHaveBeenCalledExactlyOnceWith(mountain);
    builder.build(recipe, 2, createListener());
    expect(workers).toHaveLength(1);
    vi.advanceTimersByTime(5000);
    expect(listener.onFail).not.toHaveBeenCalled();
  });

  it('ignores whatever an old request still sends', () => {
    const { workers, builder } = setUp();
    const [old, current] = [createListener(), createListener()];
    const cancel = builder.build(recipe, 1, old);
    cancel();
    expect(workers[0].requests.at(-1)).toEqual({ kind: 'cancel' });
    builder.build(recipe, 2, current);
    cancel();
    expect(workers[0].requests.at(-1)).toMatchObject({ kind: 'build', id: 2 });
    workers[0].reply({ kind: 'events', id: 1, events: [event] });
    workers[0].reply({ kind: 'done', id: 1, mountain });
    workers[0].reply({ kind: 'failed', id: 1, isNoFairMap: false });
    for (const { onEvent, onDone, onFail } of [old, current]) {
      expect(onEvent).not.toHaveBeenCalled();
      expect(onDone).not.toHaveBeenCalled();
      expect(onFail).not.toHaveBeenCalled();
    }
  });

  it.each<[string, (worker: FakeWorker) => void]>([
    [
      'crashes',
      (worker) => {
        worker.crash();
      },
    ],
    [
      'goes silent',
      () => {
        vi.advanceTimersByTime(10_001);
      },
    ],
    [
      'reports a failure',
      (worker) => {
        worker.reply({ kind: 'failed', id: 1, isNoFairMap: false });
      },
    ],
  ])('fails once when the worker %s, and starts a new one for a retry', (_, fail) => {
    const { workers, builder } = setUp();
    const listener = createListener();
    builder.build(recipe, 1, listener);
    fail(workers[0]);
    vi.advanceTimersByTime(60_000);
    expect(listener.onFail).toHaveBeenCalledExactlyOnceWith('buildFailed');
    expect(workers[0].isStopped).toBe(true);
    builder.build(recipe, 1, listener);
    expect(workers).toHaveLength(2);
  });

  it('does not count a slow build as stuck while it still reports', () => {
    const { workers, builder } = setUp();
    const listener = createListener();
    builder.build(recipe, 1, listener);
    for (let i = 0; i < 10; i++) {
      vi.advanceTimersByTime(6000);
      workers[0].reply({ kind: 'events', id: 1, events: [event] });
    }
    expect(listener.onFail).not.toHaveBeenCalled();
  });

  it('tells a seed without a fair map apart from a failure', () => {
    const { workers, builder } = setUp();
    const listener = createListener();
    builder.build(recipe, 1, listener);
    workers[0].reply({ kind: 'failed', id: 1, isNoFairMap: true });
    expect(listener.onFail).toHaveBeenCalledExactlyOnceWith('noFairMap');
    expect(workers[0].isStopped).toBe(false);
  });

  it('fails kindly in a browser that does not allow workers', async () => {
    const builder = new WorkerBuilder(() => {
      throw new Error('blocked');
    });
    const listener = createListener();
    builder.build(recipe, 1, listener);
    expect(listener.onFail).not.toHaveBeenCalled();
    await Promise.resolve();
    expect(listener.onFail).toHaveBeenCalledExactlyOnceWith('buildFailed');
  });
});

describe('the worker side', () => {
  /** Runs the server by hand: `resume` plays the part of the message queue. */
  function startServer() {
    const replies: BuildReply[] = [];
    let waiting: (() => void) | null = null;
    let time = 0;
    const server = new BuildServer({
      helper: null,
      reply: (reply) => replies.push(reply),
      rest: (resume) => {
        waiting = resume;
      },
      now: () => (time += 5),
    });
    const resume = () => {
      const next = waiting;
      waiting = null;
      next?.();
      return next !== null;
    };
    return { server, replies, resume };
  }

  it('works in slices and stops soon after a cancel', () => {
    const { server, replies, resume } = startServer();
    server.handle({ kind: 'build', id: 1, recipe, seed: 1 });
    expect(replies).toHaveLength(1);
    expect(resume()).toBe(true);
    expect(replies).toHaveLength(2);
    server.handle({ kind: 'cancel' });
    resume();
    expect(resume()).toBe(false);
    expect(replies).toHaveLength(2);
  });

  it('drops the old build when a new one comes', () => {
    const { server, replies, resume } = startServer();
    server.handle({ kind: 'build', id: 1, recipe, seed: 1 });
    server.handle({ kind: 'build', id: 2, recipe, seed: 2 });
    for (let i = 0; i < 5; i++) resume();
    expect(replies.slice(1).every(({ id }) => id === 2)).toBe(true);
  });

  it('answers with a failure instead of breaking', () => {
    const { server, replies } = startServer();
    const broken = { ...recipe, dataset: 'squares' } as unknown as Recipe;
    server.handle({ kind: 'build', id: 4, recipe: broken, seed: 1 });
    expect(replies).toEqual([{ kind: 'failed', id: 4, isNoFairMap: false }]);
  });
});
