import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  AVIF_STOPPED,
  type AvifJob,
  type AvifWorkerMessage,
  type AvifWorkerRequest,
} from '../../src/avif-worker/protocol';
import { AvifEncoder } from '../../src/render/avif-encoder';

/* AVIFs one at a time in a worker of the window's, which cancelling one ends. */

class FakeWorker {
  onmessage: ((event: { data: AvifWorkerMessage }) => void) | null = null;
  onerror: ((event: { message?: string }) => void) | null = null;
  asked: AvifWorkerRequest[] = [];
  ended = false;
  postMessage(request: AvifWorkerRequest) {
    this.asked.push(request);
  }
  terminate() {
    this.ended = true;
  }
  answer(id: number, byte = id) {
    this.onmessage?.({
      data: { type: 'reply', id, file: Uint8Array.of(byte) },
    });
  }
}

const job = (): AvifJob => ({
  picture: { width: 1, height: 1, bits: 8, data: new Uint8ClampedArray(4) },
  quality: 80,
  gray: false,
});

function encoder() {
  const workers: FakeWorker[] = [];
  const made = new AvifEncoder(() => {
    const worker = new FakeWorker();
    workers.push(worker);
    return worker as unknown as Worker;
  });
  const heard: [number, string][] = [];
  const ask = (id: number) =>
    made.encode(id, job(), ({ file, error }) =>
      heard.push([id, file ? `file ${file[0]}` : String(error)]),
    );
  return { made, workers, heard, ask };
}

describe('AVIFs encoded apart', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('go one at a time, in one worker', () => {
    const { workers, heard, ask } = encoder();
    ask(1);
    ask(2);
    expect(workers).toHaveLength(1);
    expect(workers[0].asked.map(({ id }) => id)).toEqual([1]);
    workers[0].answer(1);
    expect(workers[0].asked.map(({ id }) => id)).toEqual([1, 2]);
    workers[0].answer(2);
    expect(heard).toEqual([
      [1, 'file 1'],
      [2, 'file 2'],
    ]);
  });

  it('stopping the one being made ends the worker, and the next starts another; one waiting only goes', () => {
    const { made, workers, heard, ask } = encoder();
    ask(1);
    ask(2);
    ask(3);
    made.stop(2);
    expect(workers[0].ended).toBe(false);
    made.stop(1);
    expect(workers[0].ended).toBe(true);
    expect(workers[1].asked.map(({ id }) => id)).toEqual([3]);
    workers[1].answer(3);
    // Nothing is told of those stopped.
    expect(heard).toEqual([[3, 'file 3']]);
  });

  it('a worker that dies says so to the one it was making, and the next is made', () => {
    const { workers, heard, ask } = encoder();
    ask(1);
    ask(2);
    workers[0].onerror?.({});
    expect(heard).toEqual([[1, AVIF_STOPPED]]);
    workers[1].answer(2);
    expect(heard[1]).toEqual([2, 'file 2']);
  });

  it('its memory is given back a while after the last, and nothing is told', () => {
    const { workers, heard, ask } = encoder();
    ask(1);
    workers[0].answer(1);
    vi.advanceTimersByTime(5000);
    ask(2);
    vi.advanceTimersByTime(20_000);
    expect(workers).toHaveLength(1);
    expect(workers[0].ended).toBe(false);
    workers[0].answer(2);
    vi.advanceTimersByTime(20_000);
    expect(workers[0].ended).toBe(true);
    expect(heard).toHaveLength(2);
  });
});
