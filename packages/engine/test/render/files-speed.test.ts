import { afterAll, describe, expect, it } from 'vitest';

import {
  type FloatSamples,
  readFloatTiff,
  writeFloatTiff,
} from '../../src/codecs/float-tiff';
import { readPixelFile, writePixelFile } from '../../src/render/files';
import { fileWorkerCount } from '../../src/render/worker-pool';
import { fileThreads } from './file-threads';

/*
 * How long a 24 MP pixel file takes to write and read on one thread (as
 * the render worker did) and on the file workers (RT-140), wall time and
 * CPU time: the whole process's, and this thread's (what the render worker
 * still spends). Measured only when asked, and only run directly (turbo
 * passes a task no environment it doesn't name, so `pnpm test` always
 * skips it): `FILE_SPEED=1 pnpm --filter @photo/engine exec vitest run
 * test/render/files-speed.test.ts`. It takes a while, and its numbers go
 * in docs/high-bit-pipeline.md §3.
 */

const WIDTH = 6000;
const HEIGHT = 4000;
const THREADS = fileWorkerCount(10);
const threads = fileThreads(THREADS);

afterAll(() => threads.close());

/** Like a photo the 8-bit engine drew: smooth light, some noise, bytes / 255, opaque. */
function photoLike(): Float32Array {
  const out = new Float32Array(WIDTH * HEIGHT * 4);
  let seed = 0x2545f491;
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      seed ^= seed << 13;
      seed ^= seed >>> 17;
      seed ^= seed << 5;
      const noise = ((seed >>> 0) % 9) - 4;
      const i = (y * WIDTH + x) * 4;
      const light = 128 + 90 * Math.sin(x / 700) * Math.cos(y / 500);
      out[i] = Math.round(Math.min(255, Math.max(0, light + noise))) / 255;
      out[i + 1] =
        Math.round(Math.min(255, Math.max(0, light * 0.8 + noise))) / 255;
      out[i + 2] =
        Math.round(Math.min(255, Math.max(0, 255 - light + noise))) / 255;
      out[i + 3] = 1;
    }
  }
  return out;
}

/** A selection's mask: a feathered ellipse, alpha bytes / 255; `samples` 4 as RGBA over black. */
function maskLike(samples: FloatSamples): Float32Array {
  const out = new Float32Array(WIDTH * HEIGHT * samples);
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      const d = Math.hypot((x - 3000) / 2400, (y - 2000) / 1600);
      const alpha = Math.round(255 * Math.min(1, Math.max(0, (1 - d) * 20)));
      out[(y * WIDTH + x) * samples + samples - 1] = alpha / 255;
    }
  }
  return out;
}

type Took = { wall: number; cpu: number; thread: number };

/** Wall, process CPU and this thread's CPU, in ms. */
async function timed<T>(work: () => Promise<T>): Promise<[T, Took]> {
  const process = (
    globalThis as unknown as {
      process: {
        cpuUsage(): { user: number; system: number };
        threadCpuUsage?(): { user: number; system: number };
      };
    }
  ).process;
  const cpu = () => {
    const { user, system } = process.cpuUsage();
    return (user + system) / 1000;
  };
  const thread = () => {
    const used = process.threadCpuUsage?.();
    return used ? (used.user + used.system) / 1000 : Number.NaN;
  };
  const [w0, c0, t0] = [performance.now(), cpu(), thread()];
  const value = await work();
  return [
    value,
    {
      wall: Math.round(performance.now() - w0),
      cpu: Math.round(cpu() - c0),
      thread: Math.round(thread() - t0),
    },
  ];
}

const MiB = 1024 * 1024;

describe.skipIf(
  !(globalThis as { process?: { env: Record<string, string> } }).process?.env
    .FILE_SPEED,
)('24 MP pixel files', () => {
  it(
    'on one thread and on the file workers',
    async () => {
      const rows: Record<string, unknown>[] = [];
      const cases: [string, Float32Array, FloatSamples][] = [
        ['photo, RGBA', photoLike(), 4],
        ['mask, RGBA (before)', maskLike(4), 4],
        ['mask, one sample', maskLike(1), 1],
      ];
      // Warm the threads up.
      await writePixelFile(
        { width: 256, height: 256, samples: 4 },
        () => new Float32Array(256 * 256 * 4),
      );
      for (const [name, data, samples] of cases) {
        const shape = { width: WIDTH, height: HEIGHT, samples };
        const [alone, write1] = await timed(() =>
          writeFloatTiff({ ...shape, data }),
        );
        const [pooled, writeN] = await timed(() =>
          writePixelFile(shape, (top, rows) =>
            data.slice(top * WIDTH * samples, (top + rows) * WIDTH * samples),
          ),
        );
        expect(pooled.size).toBe(alone.size);
        const [, read1] = await timed(() => readFloatTiff(alone));
        const [, readN] = await timed(() => readPixelFile(pooled));
        rows.push({
          name,
          raw: `${((data.length * 4) / MiB).toFixed(0)} MiB`,
          file: `${(alone.size / MiB).toFixed(1)} MiB`,
          write1,
          writeN,
          read1,
          readN,
        });
      }
      console.log(
        JSON.stringify(
          { threads: THREADS, width: WIDTH, height: HEIGHT, rows },
          null,
          1,
        ),
      );
    },
    20 * 60_000,
  );
});
