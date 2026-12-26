import { describe, expect, it } from 'vitest';
import type { GridRow } from '../../src/core/landscape/loss-grid';
import type { Slice } from '../../src/core/landscape/plane';
import type { RowReply, RowRequest } from '../../src/worker/protocol';
import { type RowWorkerLike, WorkerRowHelper } from '../../src/worker/worker-row-helper';

const slice = {} as Slice;
const domain = { xMin: -1, xMax: 1, yMin: -1, yMax: 1 };
const createRow = (row: number): GridRow => ({ row, losses: new Float64Array(2) });

class FakeRowWorker implements RowWorkerLike {
  onmessage: RowWorkerLike['onmessage'] = null;
  onerror: RowWorkerLike['onerror'] = null;
  readonly requests: RowRequest[] = [];

  postMessage(request: RowRequest): void {
    this.requests.push(request);
  }

  reply(data: RowReply): void {
    this.onmessage?.({ data } as MessageEvent<RowReply>);
  }
}

describe('the helper that reads rows', () => {
  it('hands over every row once, and none of an older map', () => {
    const worker = new FakeRowWorker();
    const helper = new WorkerRowHelper(() => worker);
    helper.start(slice, domain);
    worker.reply({ id: 1, row: createRow(127) });
    expect(helper.collect()).toEqual([createRow(127)]);
    expect(helper.collect()).toEqual([]);

    worker.reply({ id: 1, row: createRow(126) });
    helper.start(slice, domain);
    worker.reply({ id: 1, row: createRow(125) });
    worker.reply({ id: 2, row: createRow(127) });
    expect(helper.collect()).toEqual([createRow(127)]);
  });

  it('forgets everything after a stop', () => {
    const worker = new FakeRowWorker();
    const helper = new WorkerRowHelper(() => worker);
    helper.stop();
    expect(worker.requests).toEqual([]);
    helper.start(slice, domain);
    worker.reply({ id: 1, row: createRow(127) });
    helper.stop();
    worker.reply({ id: 1, row: createRow(126) });
    expect(helper.collect()).toEqual([]);
    expect(worker.requests.map(({ kind }) => kind)).toEqual(['read', 'stop']);
  });

  it('brings nothing when its worker cannot start or breaks, and never throws', () => {
    const blocked = new WorkerRowHelper(() => {
      throw new Error('blocked');
    });
    blocked.start(slice, domain);
    expect(blocked.collect()).toEqual([]);

    const worker = new FakeRowWorker();
    const helper = new WorkerRowHelper(() => worker);
    helper.start(slice, domain);
    worker.onerror?.({ preventDefault: () => undefined } as ErrorEvent);
    helper.start(slice, domain);
    helper.stop();
    expect(worker.requests).toHaveLength(1);
  });
});
