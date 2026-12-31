import { Worker as NodeWorker } from 'node:worker_threads';

import { afterEach, describe, expect, it } from 'vitest';

import { lutAsset, lutFileBytes, parseCube } from '../../src/core/color/lut';
import { readSmallLut, smallLut } from '../../src/core/color/lut-small';
import {
  isLutStopped,
  LutReader,
  LutStoppedError,
} from '../../src/render/lut-reader';

/*
 * `.cube` files are read in a worker of their own (here a Node thread
 * running the worker's own `serveLuts`: lut-thread.mjs), which the window
 * holds: one at a time, what the person waits for before the files being
 * put in the library, and a read that is stopped ends its worker while the
 * others go on.
 */

let threads: { ended: boolean; thread: NodeWorker }[] = [];

function lutThread(): Worker {
  const thread = new NodeWorker(new URL('./lut-thread.mjs', import.meta.url));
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

afterEach(async () => {
  await Promise.all(threads.map(({ thread }) => thread.terminate()));
  threads = [];
});

/** A .cube file's text, `size` points a side, its blue turned by `tint`. */
function cube(size: number, tint = 0) {
  const lines = [`TITLE "Look ${tint}"`, `LUT_3D_SIZE ${size}`];
  for (let b = 0; b < size; b++) {
    for (let g = 0; g < size; g++) {
      for (let r = 0; r < size; r++) {
        lines.push(
          `${r / (size - 1)} ${g / (size - 1)} ${(b / (size - 1)) * (1 - tint / 100)}`,
        );
      }
    }
  }
  return lines.join('\n');
}

const file = (text: string) => new Blob([text]);
/** One that takes the worker a moment: 256 points a side, every line the same. */
const large = () =>
  new Blob(['LUT_3D_SIZE 256\n', ...Array(256).fill('0 0 0\n'.repeat(65536))]);

describe('the LUT worker', () => {
  it('reads the very table the file holds, with its small one', async () => {
    const text = cube(9, 20);
    const read = await new LutReader(lutThread).read(file(text), {
      whole: true,
    });
    const table = parseCube(text);
    const kept = lutAsset(table);
    expect(read.asset).toBe(kept.id);
    expect(read.title).toBe('Look 20');
    expect(new Uint8Array(await (read.table as Blob).arrayBuffer())).toEqual(
      new Uint8Array(await kept.blob.arrayBuffer()),
    );
    expect(readSmallLut(read.small)).toEqual(smallLut(table));
  });

  it('hands over the whole table only when asked', async () => {
    const read = await new LutReader(lutThread).read(file(cube(3)));
    expect(read.table).toBeUndefined();
  });

  it('says what is wrong with a file, and reads the next', async () => {
    const reader = new LutReader(lutThread);
    const broken = reader.read(file('LUT_3D_SIZE 2\n0 0 0\n'));
    const next = reader.read(file(cube(3)));
    await expect(broken).rejects.toThrow(
      'The file has 1 colors; a size 2 LUT needs 8.',
    );
    expect((await next).title).toBe('Look 0');
    expect(threads).toHaveLength(1);
  });

  it('reads what is waited for before the files queued', async () => {
    const reader = new LutReader(lutThread);
    const done: string[] = [];
    const read = (tint: number, first = false) =>
      reader
        .read(file(cube(3, tint)), { first })
        .then(({ title }) => done.push(title));
    await Promise.all([read(1), read(2), read(3), read(4, true)]);
    expect(done).toEqual(['Look 1', 'Look 4', 'Look 2', 'Look 3']);
  });

  it('stops one at once, its worker ended, and goes on with the others', async () => {
    const reader = new LutReader(lutThread);
    const stop = new AbortController();
    const long = reader.read(large(), { signal: stop.signal });
    const next = reader.read(file(cube(3, 7)));
    // Its reading has begun.
    await new Promise((resolve) => setTimeout(resolve, 150));
    const stopped = performance.now();
    stop.abort();
    await expect(long).rejects.toBeInstanceOf(LutStoppedError);
    expect(performance.now() - stopped).toBeLessThan(100);
    expect(threads[0].ended).toBe(true);
    expect((await next).title).toBe('Look 7');
    expect(threads).toHaveLength(2);
  });

  it('stops ones that wait without ending the worker', async () => {
    const reader = new LutReader(lutThread);
    const stop = new AbortController();
    const first = reader.read(file(cube(9)));
    const waiting = [1, 2].map((tint) =>
      reader.read(file(cube(3, tint)), { signal: stop.signal }),
    );
    stop.abort();
    for (const each of waiting) {
      expect(await each.catch(isLutStopped)).toBe(true);
    }
    expect((await first).title).toBe('Look 0');
    expect(threads.map(({ ended }) => ended)).toEqual([false]);
    // Already stopped: nothing starts.
    await expect(
      reader.read(file(cube(3)), { signal: stop.signal }),
    ).rejects.toBeInstanceOf(LutStoppedError);
  });

  it('reads a 256-point table to the very bytes the window’s own reading gave', async () => {
    const blob = large();
    const read = await new LutReader(lutThread).read(blob, { whole: true });
    const table = parseCube(new Uint8Array(await blob.arrayBuffer()));
    expect(read.asset).toBe(lutAsset(table).id);
    const kept = new Uint8Array(await (read.table as Blob).arrayBuffer());
    const own = lutFileBytes(table);
    expect(kept.length).toBe(own.length);
    // Not `toEqual`: 201 MB of it.
    expect(kept.findIndex((byte, i) => byte !== own[i])).toBe(-1);
  }, 60_000);
});
