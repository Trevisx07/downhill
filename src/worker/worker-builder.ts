import type { Recipe } from '../core/landscape/mountain';
import type { BuildFailure, BuildListener, MountainBuilder } from '../game/mountain-builder';
import type { BuildReply, BuildRequest } from './protocol';

/** Longest silence before a worker counts as stuck. It normally reports every few hundredths. */
const SILENCE_MS = 10_000;

/** The part of the browser's Worker that is used here, so that tests can stand in for it. */
export interface WorkerLike {
  onmessage: ((event: MessageEvent<BuildReply>) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
  onmessageerror: ((event: MessageEvent) => void) | null;
  postMessage(request: BuildRequest): void;
  terminate(): void;
}

/** Builds mountains in a worker. A worker that fails is thrown away, so a retry starts fresh. */
export class WorkerBuilder implements MountainBuilder {
  readonly #startWorker: () => WorkerLike;
  #worker: WorkerLike | null = null;
  #current: { readonly id: number; readonly listener: BuildListener } | null = null;
  #lastId = 0;
  #silence: ReturnType<typeof setTimeout> | undefined;

  constructor(startWorker: () => WorkerLike) {
    this.#startWorker = startWorker;
  }

  build(recipe: Recipe, seed: number, listener: BuildListener): () => void {
    const id = ++this.#lastId;
    this.#current = { id, listener };
    this.#waitForReply();
    try {
      this.#worker ??= this.#connect();
      this.#worker.postMessage({ kind: 'build', id, recipe, seed });
    } catch {
      // Some privacy settings block workers. The caller first gets its cancel function.
      queueMicrotask(() => {
        if (this.#current?.id === id) this.#giveUp();
      });
    }
    return () => {
      if (this.#current?.id !== id) return;
      this.#finish();
      this.#worker?.postMessage({ kind: 'cancel' });
    };
  }

  #connect(): WorkerLike {
    const worker = this.#startWorker();
    worker.onmessage = ({ data }) => {
      this.#receive(data);
    };
    worker.onerror = worker.onmessageerror = () => {
      this.#giveUp();
    };
    return worker;
  }

  #receive(reply: BuildReply): void {
    // Replies to a cancelled or replaced request can still be on their way.
    if (this.#current?.id !== reply.id) return;
    const { listener } = this.#current;
    switch (reply.kind) {
      case 'events':
        this.#waitForReply();
        reply.events.forEach(listener.onEvent);
        break;
      case 'done':
        this.#finish();
        listener.onDone(reply.mountain);
        break;
      case 'failed':
        if (reply.isNoFairMap) this.#fail('noFairMap');
        else this.#giveUp();
        break;
    }
  }

  #waitForReply(): void {
    clearTimeout(this.#silence);
    this.#silence = setTimeout(() => {
      this.#giveUp();
    }, SILENCE_MS);
  }

  #finish(): void {
    clearTimeout(this.#silence);
    this.#current = null;
  }

  #giveUp(): void {
    this.#worker?.terminate();
    this.#worker = null;
    this.#fail('buildFailed');
  }

  #fail(failure: BuildFailure): void {
    const listener = this.#current?.listener;
    this.#finish();
    listener?.onFail(failure);
  }
}
