import { readRowsFromEnd } from '../core/landscape/loss-grid';
import { LossPlane } from '../core/landscape/plane';
import type { RowReply, RowRequest } from './protocol';
import { TURN_MS, createRest } from './turns';

/** The part of a worker's own scope that is used here. */
interface WorkerScope {
  onmessage: ((event: MessageEvent<RowRequest>) => void) | null;
  postMessage(reply: RowReply, transfer: ArrayBuffer[]): void;
}

const scope = self as unknown as WorkerScope;
const rest = createRest();
let currentId: number | null = null;

function work(id: number, rows: ReturnType<typeof readRowsFromEnd>): void {
  const end = performance.now() + TURN_MS;
  while (currentId === id && performance.now() < end) {
    const step = rows.next();
    if (step.done) return;
    scope.postMessage({ id, row: step.value }, [step.value.losses.buffer]);
  }
  rest(() => {
    if (currentId === id) work(id, rows);
  });
}

scope.onmessage = ({ data }) => {
  if (data.kind === 'stop') {
    currentId = null;
    return;
  }
  const { id, slice, domain } = data;
  const plane = new LossPlane(slice);
  currentId = id;
  work(
    id,
    readRowsFromEnd(domain, (x, y) => plane.value(x, y)),
  );
};
