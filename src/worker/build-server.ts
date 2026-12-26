import {
  type BuildEvent,
  NoFairMapError,
  type RowHelper,
  buildMountain,
} from '../core/landscape/mountain';
import type { BuildReply, BuildRequest } from './protocol';
import { TURN_MS } from './turns';

export interface ServerOptions {
  /** Shares the work. Null reads the whole map here. */
  readonly helper: RowHelper | null;
  readonly reply: (reply: BuildReply, transfer: ArrayBuffer[]) => void;
  /** Calls back once waiting messages have been handled. */
  readonly rest: (resume: () => void) => void;
  readonly now: () => number;
}

/** Runs one build at a time in short turns. */
export class BuildServer {
  readonly #options: ServerOptions;
  #currentId: number | null = null;

  constructor(options: ServerOptions) {
    this.#options = options;
  }

  handle(request: BuildRequest): void {
    if (request.kind === 'cancel') {
      this.#stop();
      return;
    }
    const { id, recipe, seed } = request;
    this.#currentId = id;
    this.#work(id, buildMountain(recipe, seed, this.#options.helper));
  }

  #stop(): void {
    this.#currentId = null;
    this.#options.helper?.stop();
  }

  #work(id: number, build: ReturnType<typeof buildMountain>): void {
    if (this.#currentId !== id) return;
    const { reply, rest, now } = this.#options;
    const events: BuildEvent[] = [];
    try {
      const end = now() + TURN_MS;
      do {
        const step = build.next();
        if (step.done) {
          this.#currentId = null;
          reply({ kind: 'events', id, events }, listBuffers(events));
          reply({ kind: 'done', id, mountain: step.value }, [step.value.ground.heights.buffer]);
          return;
        }
        events.push(step.value);
      } while (now() < end);
    } catch (error) {
      this.#stop();
      reply({ kind: 'failed', id, isNoFairMap: error instanceof NoFairMapError }, []);
      return;
    }
    reply({ kind: 'events', id, events }, listBuffers(events));
    rest(() => {
      this.#work(id, build);
    });
  }
}

function listBuffers(events: readonly BuildEvent[]): ArrayBuffer[] {
  return events.flatMap((event) => (event.kind === 'ground' ? [event.ground.heights.buffer] : []));
}
