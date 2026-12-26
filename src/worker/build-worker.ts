import { BuildServer } from './build-server';
import type { BuildReply, BuildRequest } from './protocol';
import { createRest } from './turns';
import { WorkerRowHelper } from './worker-row-helper';

/** The part of a worker's own scope that is used here. */
interface WorkerScope {
  onmessage: ((event: MessageEvent<BuildRequest>) => void) | null;
  postMessage(reply: BuildReply, transfer: ArrayBuffer[]): void;
}

const scope = self as unknown as WorkerScope;
const server = new BuildServer({
  helper: new WorkerRowHelper(
    () => new Worker(new URL('./row-worker.ts', import.meta.url), { type: 'module' }),
  ),
  reply: (reply, transfer) => {
    scope.postMessage(reply, transfer);
  },
  rest: createRest(),
  now: () => performance.now(),
});
scope.onmessage = ({ data }) => {
  server.handle(data);
};
