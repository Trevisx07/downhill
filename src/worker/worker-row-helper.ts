import type { GridRow } from '../core/landscape/loss-grid';
import type { RowHelper } from '../core/landscape/mountain';
import type { Slice } from '../core/landscape/plane';
import type { Domain } from '../core/surfaces/surface';
import type { RowReply, RowRequest } from './protocol';

/** The part of the browser's Worker that is used here, so that tests can stand in for it. */
export interface RowWorkerLike {
  onmessage: ((event: MessageEvent<RowReply>) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
  postMessage(request: RowRequest): void;
}

/**
 * Lets a second worker read rows of the map. It is only there for speed: when it cannot start or
 * breaks, no more rows arrive, and the build reads them itself.
 */
export class WorkerRowHelper implements RowHelper {
  readonly #startWorker: () => RowWorkerLike;
  #worker: RowWorkerLike | null = null;
  #isBroken = false;
  #id = 0;
  #ready: GridRow[] = [];

  constructor(startWorker: () => RowWorkerLike) {
    this.#startWorker = startWorker;
  }

  start(slice: Slice, domain: Domain): void {
    this.#ready = [];
    this.#send({ kind: 'read', id: ++this.#id, slice, domain });
  }

  collect(): readonly GridRow[] {
    const rows = this.#ready;
    this.#ready = [];
    return rows;
  }

  stop(): void {
    this.#id++;
    this.#ready = [];
    if (this.#worker) this.#send({ kind: 'stop' });
  }

  #send(request: RowRequest): void {
    if (this.#isBroken) return;
    try {
      this.#worker ??= this.#connect();
      this.#worker.postMessage(request);
    } catch {
      this.#isBroken = true;
    }
  }

  #connect(): RowWorkerLike {
    const worker = this.#startWorker();
    worker.onmessage = ({ data: { id, row } }) => {
      // Rows of an older map can still be on their way.
      if (id === this.#id) this.#ready.push(row);
    };
    worker.onerror = (event) => {
      // An error that nobody handles here would also stop the build.
      event.preventDefault();
      this.#isBroken = true;
    };
    return worker;
  }
}
