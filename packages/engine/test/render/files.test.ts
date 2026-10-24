import { Worker as NodeWorker } from 'node:worker_threads';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import {
  type FloatSamples,
  readFloatTiff,
  writeFloatTiff,
} from '../../src/codecs/float-tiff';
import {
  connectFiles,
  filePorts,
  filesLost,
  readPixelFile,
  writePixelFile,
} from '../../src/render/files';
import { fileWorkerCount, WorkerPool } from '../../src/render/worker-pool';

/*
 * The pixel files the render worker keeps are deflated and inflated by the
 * file workers (RT-140), here Node threads running the file worker's own
 * `serveFiles` (file-thread.mjs), started and stopped by the same pool the
 * window uses. The render worker's side only hands floats over and puts
 * the file together: on this thread nothing deflates or inflates, which
 * the stand-in Deflate below counts.
 */

const calls = vi.hoisted(() => ({ deflate: 0, inflate: 0 }));

vi.mock('../../src/codecs/deflate', async (original) => {
  const real = await original<typeof import('../../src/codecs/deflate')>();
  return {
    deflate: (bytes: Uint8Array) => {
      calls.deflate++;
      return real.deflate(bytes);
    },
    inflateAtMost: (bytes: Uint8Array, most: number) => {
      calls.inflate++;
      return real.inflateAtMost(bytes, most);
    },
  };
});

/** A Node thread running the file worker, as a window's Worker. */
function fileThread(): Worker {
  const thread = new NodeWorker(new URL('./file-thread.mjs', import.meta.url));
  const worker = {
    onmessage: null as ((event: { data: unknown }) => void) | null,
    onerror: null as ((event: { message: string }) => void) | null,
    postMessage: (message: unknown, transfer?: Transferable[]) =>
      thread.postMessage(message, transfer),
    terminate: () => {
      void thread.terminate();
    },
  };
  thread.on('message', (data) => worker.onmessage?.({ data }));
  thread.on('error', (error) => worker.onerror?.({ message: error.message }));
  return worker as unknown as Worker;
}

const THREADS = 3;
/** Threads that said they were ready, waited on. */
const readies: (() => void)[] = [];
const pool = new WorkerPool({
  size: () => THREADS,
  start: fileThread,
  receive: () => readies.shift()?.(),
  // As the window does: the render worker hears they stopped.
  lost: () => filesLost(),
  stopped: 'Saving the pixels stopped.',
});
/** Times the render worker asked for ports, and every port it was given. */
let asked = 0;
const given: MessagePort[] = [];

beforeAll(() => {
  connectFiles((message) => {
    if (message.type !== 'file-ports') return;
    asked++;
    // The window answers later, as a message.
    setTimeout(() => {
      const ports = pool.ports();
      given.push(...ports);
      filePorts(ports);
    });
  });
});

afterAll(() => {
  pool.fail(new Error('Done.'));
  for (const port of given) port.close();
});

/** Floats whose bits are every awkward case, then noise of any bits. */
function awkward(length: number): Float32Array {
  const words = new Uint32Array(length);
  const cases = [
    0x00000000, // +0
    0x80000000, // −0
    0x3f800000, // 1
    0x40490fdb, // π: past 1
    0xbf000000, // −0.5: under 0
    0x7f800000, // +∞
    0xff800000, // −∞
    0x7fc12345, // a quiet NaN with a payload
    0xffc00001, // a negative NaN with a payload
    0x7f800001, // a signaling NaN
    0x00000001, // the smallest subnormal
  ];
  let seed = 0x9e3779b9;
  for (let i = 0; i < words.length; i++) {
    if (i < cases.length) words[i] = cases[i];
    else {
      seed ^= seed << 13;
      seed ^= seed >>> 17;
      seed ^= seed << 5;
      words[i] = seed >>> 0;
    }
  }
  return new Float32Array(words.buffer);
}

/** The bands of a picture, as the render worker reads them off its canvas: a buffer each. */
const bandsOf =
  (data: Float32Array, width: number, samples: number) =>
  (top: number, rows: number) =>
    data.slice(top * width * samples, (top + rows) * width * samples);

async function sameBytes(a: Blob, b: Blob): Promise<boolean> {
  const x = new Uint8Array(await a.arrayBuffer());
  const y = new Uint8Array(await b.arrayBuffer());
  if (x.length !== y.length) return false;
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false;
  return true;
}

function sameBits(a: Float32Array, b: Float32Array): boolean {
  if (a.length !== b.length) return false;
  const x = new Uint32Array(a.buffer, a.byteOffset, a.length);
  const y = new Uint32Array(b.buffer, b.byteOffset, b.length);
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false;
  return true;
}

describe('the file workers', () => {
  it('write the single-thread writer’s file, byte for byte, RGBA and masks', async () => {
    for (const samples of [4, 1] as FloatSamples[]) {
      const [width, height] = [700, 600];
      const data = awkward(width * height * samples);
      const alone = await writeFloatTiff({ width, height, data, samples });
      calls.deflate = 0;
      const pooled = await writePixelFile(
        { width, height, samples },
        bandsOf(data, width, samples),
      );
      // Nothing on this thread deflated: the file workers did.
      expect(calls.deflate).toBe(0);
      expect(await sameBytes(pooled, alone)).toBe(true);
    }
  });

  it('read every float back bit for bit, a mask’s NaN, −0 and past 0–1 too', async () => {
    for (const samples of [1, 4] as FloatSamples[]) {
      const [width, height] = [513, 300];
      const data = awkward(width * height * samples);
      const file = await writePixelFile(
        { width, height, samples },
        bandsOf(data, width, samples),
      );
      calls.inflate = 0;
      const back = await readPixelFile(file);
      expect(calls.inflate).toBe(0);
      expect([back.width, back.height, back.samples]).toEqual([
        width,
        height,
        samples,
      ]);
      expect(sameBits(back.data, data)).toBe(true);
      expect(sameBits((await readFloatTiff(file)).data, data)).toBe(true);
    }
  });

  it('take each band handed over, never copied', async () => {
    const band = new Float32Array(10 * 4);
    await writePixelFile({ width: 10, height: 1, samples: 4 }, () => band);
    // Transferred: this thread no longer has it.
    expect(band.length).toBe(0);
  });

  it('fail what was asked when one dies, and start again for the next', async () => {
    const before = asked;
    // Each thread's next band kills it; each says it heard.
    await Promise.all(
      pool.running.map(
        (worker) =>
          new Promise<void>((resolve) => {
            readies.push(resolve);
            worker.postMessage({ type: 'crash' });
            worker.postMessage({ type: 'ready' });
          }),
      ),
    );
    const data = awkward(300 * 300 * 4);
    await expect(
      writePixelFile(
        { width: 300, height: 300, samples: 4 },
        bandsOf(data, 300, 4),
      ),
    ).rejects.toThrow(/stopped/);
    expect(pool.running).toHaveLength(0);
    // The next one asks for the workers again, and they start.
    const file = await writePixelFile(
      { width: 300, height: 300, samples: 4 },
      bandsOf(data, 300, 4),
    );
    expect(asked).toBe(before + 1);
    expect(pool.running).toHaveLength(THREADS);
    expect(sameBits((await readPixelFile(file)).data, data)).toBe(true);
  });

  it('are as many as the cores but two, one to eight', () => {
    expect(fileWorkerCount(10)).toBe(8);
    expect(fileWorkerCount(12)).toBe(8);
    expect(fileWorkerCount(6)).toBe(4);
    expect(fileWorkerCount(2)).toBe(1);
    expect(fileWorkerCount(1)).toBe(1);
    expect(fileWorkerCount(undefined)).toBe(2);
  });
});
