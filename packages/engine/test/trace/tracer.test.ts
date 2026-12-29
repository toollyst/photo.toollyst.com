import { Worker as NodeWorker } from 'node:worker_threads';

import { afterEach, describe, expect, it } from 'vitest';

import type { PixelBytes } from '../../src/render/protocol';
import {
  isTraceStopped,
  TRACE_STOPPED,
  Tracer,
  TraceStoppedError,
} from '../../src/render/tracer';

/*
 * Image Trace runs in a trace worker of its own (here a Node thread running
 * the worker's own `serveTraces`: trace-thread.mjs), which the window holds, so a trace of minutes leaves
 * the render worker (here, this thread) running, and stopping a trace ends
 * its worker: nothing comes of it, and the next trace starts a new one.
 */

/** Every trace thread started, and whether each was ended. */
let threads: { ended: boolean; thread: NodeWorker }[] = [];

function traceThread(): Worker {
  const thread = new NodeWorker(new URL('./trace-thread.mjs', import.meta.url));
  const made = { ended: false, thread };
  threads.push(made);
  const worker = {
    onmessage: null as ((event: { data: unknown }) => void) | null,
    onerror: null as ((event: { message: string }) => void) | null,
    postMessage: (message: unknown, transfer?: Transferable[]) =>
      thread.postMessage(message, transfer),
    terminate: () => {
      made.ended = true;
      void thread.terminate();
    },
  };
  thread.on('message', (data) => worker.onmessage?.({ data }));
  thread.on('error', (error) => worker.onerror?.({ message: error.message }));
  return worker as unknown as Worker;
}

const tracer = () => new Tracer(traceThread);

afterEach(async () => {
  // Each test's threads end with it.
  await Promise.all(threads.map(({ thread }) => thread.terminate()));
  threads = [];
});

/** A white picture with a red square in it. */
function picture(width = 60, height = 40): PixelBytes {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const red = x > 10 && x < 40 && y > 10 && y < 30;
      data.set(
        red ? [220, 20, 20, 255] : [255, 255, 255, 255],
        (y * width + x) * 4,
      );
    }
  }
  return { width, height, data };
}

const drawn = () => Promise.resolve(picture());

/** True once `promise` is settled, checked after this thread's other work. */
async function settled(promise: Promise<unknown>) {
  let done = false;
  void promise.then(
    () => {
      done = true;
    },
    () => {
      done = true;
    },
  );
  await new Promise((resolve) => setTimeout(resolve, 0));
  return done;
}

describe('the trace worker', () => {
  it('traces the picture on its own thread, saying what it does', async () => {
    const said: string[] = [];
    const { width, height, shapes } = await tracer().trace(
      drawn,
      { preset: 'logo', colors: 2 },
      { status: (message) => said.push(message) },
    );
    expect([width, height]).toEqual([60, 40]);
    expect(shapes.map(({ color }) => color)).toEqual(['#ffffff', '#dc1414']);
    expect(said).toEqual(['Finding the colors…', 'Tracing the shapes…']);
    expect(threads).toHaveLength(1);
  });

  it('holds up nothing on this thread, and stopping it ends its worker', async () => {
    const traces = tracer();
    const holding = traces.hold(20_000);
    const stop = new AbortController();
    const trace = traces.trace(
      drawn,
      { preset: 'logo' },
      { signal: stop.signal },
    );
    await holding;

    // Meanwhile this thread (the render worker's place) runs on.
    const started = performance.now();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(performance.now() - started).toBeLessThan(1000);
    expect(await settled(trace)).toBe(false);

    stop.abort();
    await expect(trace).rejects.toBeInstanceOf(TraceStoppedError);
    await expect(trace).rejects.toThrow(TRACE_STOPPED);
    expect(threads.map(({ ended }) => ended)).toEqual([true]);

    // The next trace starts the worker again.
    const next = await traces.trace(drawn, { preset: 'logo', colors: 2 });
    expect(next.shapes).toHaveLength(2);
    expect(threads.map(({ ended }) => ended)).toEqual([true, false]);
  });

  it('stops a trace waiting its turn without ending the one in the worker', async () => {
    const traces = tracer();
    const holding = traces.hold(1500);
    const first = traces.trace(drawn, { preset: 'logo', colors: 2 });
    await holding;
    let drew = false;
    const stop = new AbortController();
    const second = traces.trace(
      () => {
        drew = true;
        return drawn();
      },
      { preset: 'logo' },
      { signal: stop.signal },
    );
    stop.abort();
    await expect(second).rejects.toBeInstanceOf(TraceStoppedError);
    // The first goes on, in the same worker.
    expect((await first).shapes).toHaveLength(2);
    expect(drew).toBe(false);
    expect(threads.map(({ ended }) => ended)).toEqual([false]);
  });

  it('stops a trace while its picture is drawn: no worker starts', async () => {
    let give: (value: PixelBytes) => void = () => {};
    const drawing = new Promise<PixelBytes>((resolve) => {
      give = resolve;
    });
    const stop = new AbortController();
    const trace = tracer().trace(
      () => drawing,
      { preset: 'logo' },
      {
        signal: stop.signal,
      },
    );
    await new Promise((resolve) => setTimeout(resolve, 0));
    stop.abort();
    await expect(trace).rejects.toBeInstanceOf(TraceStoppedError);
    give(picture());
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(threads).toEqual([]);
  });

  it('does nothing for a trace stopped before it starts', async () => {
    const stop = new AbortController();
    stop.abort();
    let drew = false;
    const trace = tracer().trace(
      () => {
        drew = true;
        return drawn();
      },
      { preset: 'logo' },
      { signal: stop.signal },
    );
    await expect(trace).rejects.toBeInstanceOf(TraceStoppedError);
    expect(drew).toBe(false);
    expect(threads).toEqual([]);
  });

  it('says why a trace failed, never as stopped, and the next one runs', async () => {
    const traces = tracer();
    const failed = traces.trace(
      () => Promise.reject(new Error('There is no photo nope.')),
      { preset: 'logo' },
    );
    await expect(failed).rejects.toThrow('There is no photo nope.');
    await failed.catch((error) => expect(isTraceStopped(error)).toBe(false));
    // A picture whose bytes don't fit its size: the tracer says so, and a
    // fresh worker takes the next trace.
    const broken = traces.trace(
      () => Promise.resolve({ ...picture(), width: 1000 }),
      { preset: 'logo' },
    );
    await expect(broken).rejects.toThrow();
    await broken.catch((error) => expect(isTraceStopped(error)).toBe(false));
    const next = await traces.trace(drawn, { preset: 'logo', colors: 2 });
    expect(next.shapes).toHaveLength(2);
  });
});
