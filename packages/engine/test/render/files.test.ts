import { inflateSync } from 'node:zlib';
import { afterAll, describe, expect, it, vi } from 'vitest';

import { type DeflateStream, deflateStream } from '../../src/codecs/deflate';
import {
  deflateBand,
  type FloatSamples,
  readFloatTiff,
  writeFloatTiff,
} from '../../src/codecs/float-tiff';
import { writeIcc } from '../../src/color/icc-file';
import { RGB_SPACES } from '../../src/color/profiles';
import { toWorkingSpace } from '../../src/color/working-space';
import {
  deflateStreamOnFiles,
  pixelBytesOf,
  pixelFileOfBytes,
  pixelFileOfFloats,
  readPixelFile,
  readPixelFileBands,
  writePixelFile,
} from '../../src/render/files';
import { GivenPorts } from '../../src/render/given-ports';
import { fileWorkerCount } from '../../src/render/worker-pool';
import { fileThreads } from './file-threads';

/*
 * The pixel files the render worker keeps are deflated and inflated by the
 * file workers (RT-140), here Node threads (`file-threads.ts`). The render
 * worker's side only hands floats over and puts
 * the file together: on this thread nothing deflates or inflates, which
 * the stand-in Deflate below counts.
 */

const calls = vi.hoisted(() => ({ deflate: 0, inflate: 0 }));

vi.mock('../../src/codecs/deflate', async (original) => {
  const real = await original<typeof import('../../src/codecs/deflate')>();
  return {
    ...real,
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

const THREADS = 3;
const threads = fileThreads(THREADS);
const { pool } = threads;

afterAll(() => threads.close());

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

/** The pieces as one. */
const joined = async (pieces: Uint8Array[]) =>
  new Uint8Array(await new Blob(pieces as BlobPart[]).arrayBuffer());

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

  it('write the same file from bands that come later (read off the GPU), one asked for at a time', async () => {
    const [width, height] = [300, 700];
    const data = awkward(width * height * 4);
    const alone = await writeFloatTiff({ width, height, data, samples: 4 });
    const sync = bandsOf(data, width, 4);
    let waiting = 0;
    let most = 0;
    const later = await writePixelFile(
      { width, height, samples: 4 },
      async (top, rows) => {
        waiting++;
        most = Math.max(most, waiting);
        await new Promise((done) => setTimeout(done, 1));
        waiting--;
        return sync(top, rows);
      },
    );
    expect(await sameBytes(later, alone)).toBe(true);
    expect(most).toBe(1);
  });

  it('fail when a band that comes later does, leaving no question unheard', async () => {
    await expect(
      writePixelFile({ width: 10, height: 600, samples: 4 }, async (top) => {
        if (top > 0) throw new Error('The GPU went away.');
        return new Float32Array(10 * 256 * 4);
      }),
    ).rejects.toThrow(/GPU went away/);
  });

  it('hand each band read on as it comes, the shape first, every bit', async () => {
    for (const samples of [4, 1] as FloatSamples[]) {
      const [width, height] = [257, 900];
      const data = awkward(width * height * samples);
      const file = await writePixelFile(
        { width, height, samples },
        bandsOf(data, width, samples),
      );
      const rowsSeen: number[] = [];
      const back = await readPixelFileBands(file, (shape) => {
        expect(shape).toEqual({ width, height, samples });
        const into = new Float32Array(width * height * samples);
        return [
          into,
          (floats, top, rows) => {
            expect(floats.length).toBe(width * rows * samples);
            rowsSeen.push(rows);
            into.set(floats, top * width * samples);
          },
        ];
      });
      expect(rowsSeen.reduce((a, b) => a + b, 0)).toBe(height);
      expect(rowsSeen.length).toBeGreaterThan(1);
      expect(sameBits(back, data)).toBe(true);
    }
  });

  it('take each band handed over, never copied', async () => {
    const band = new Float32Array(10 * 4);
    await writePixelFile({ width: 10, height: 1, samples: 4 }, () => band);
    // Transferred: this thread no longer has it.
    expect(band.length).toBe(0);
  });

  it('fail what was asked when one dies, and start again for the next', async () => {
    const data = awkward(300 * 300 * 4);
    // Running, then each thread's next band kills it.
    await writePixelFile(
      { width: 300, height: 300, samples: 4 },
      bandsOf(data, 300, 4),
    );
    const before = threads.asked();
    await threads.tellAll({ type: 'crash' });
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
    expect(threads.asked()).toBe(before + 1);
    expect(pool.running).toHaveLength(THREADS);
    expect(sameBits((await readPixelFile(file)).data, data)).toBe(true);
  });

  it('have no more floats out than allowed, a band behind a slow one counted', async () => {
    const [width, height] = [100, 256 * 9];
    const size = 100 * 256 * 16;
    const kept: { band: Float32Array; top: number }[] = [];
    let most = 0;
    const data = awkward(width * height * 4);
    const sync = bandsOf(data, width, 4);
    const alone = await writeFloatTiff({ width, height, data });
    // No answer comes for the first band until the others are asked for.
    const answers: (() => void)[] = [];
    const spied = vi
      .spyOn(GivenPorts.prototype, 'ask')
      .mockImplementation((_port, request) => {
        const { band, rows } = request(0) as {
          band: Float32Array;
          rows: number;
        };
        return new Promise((resolve) => {
          answers.push(() =>
            resolve(deflateBand(band, width, rows, 4) as never),
          );
        });
      });
    try {
      let done = false;
      const written = writePixelFile(
        { width, height, samples: 4 },
        (top, rows) => {
          const band = sync(top, rows);
          kept.push({ band, top });
          return band;
        },
        { held: 3 * size, part: 1000 },
      ).finally(() => {
        done = true;
      });
      let answered = 0;
      while (!done) {
        await new Promise((resolve) => setTimeout(resolve, 5));
        // Those out: read, not answered, or answered behind one that isn't.
        most = Math.max(most, kept.length - answered);
        expect(kept.length - answered).toBeLessThanOrEqual(3);
        const waiting = answers.slice(answered, kept.length).reverse();
        answered = kept.length;
        for (const answer of waiting) answer();
      }
      expect(most).toBe(3);
      expect(await sameBytes(await written, alone)).toBe(true);
    } finally {
      spied.mockRestore();
    }
  });

  it('make one zlib stream a piece at a time, in order, the bytes this thread makes', async () => {
    const pieces = [40_000, 1, 70_001, 3].map((length, k) =>
      Uint8Array.from({ length }, (_, i) => (i * (k + 7)) % 253),
    );
    const make = async (stream: DeflateStream) => {
      const out: Uint8Array[] = [];
      for (const piece of pieces) out.push(await stream.push(piece.slice()));
      out.push(await stream.finish());
      return joined(out);
    };
    const [a, b] = await Promise.all([
      make(deflateStreamOnFiles()),
      make(deflateStreamOnFiles()),
    ]);
    expect([...inflateSync(a)]).toEqual([...(await joined(pieces))]);
    expect(b).toEqual(a);
    expect(await make(deflateStream())).toEqual(a);
  });

  it('do not know a stream let go, or one from before they stopped', async () => {
    const piece = () => new Uint8Array(1000);
    const gone = deflateStreamOnFiles();
    await gone.push(piece());
    gone.abort();
    await expect(gone.push(piece())).rejects.toThrow(/stopped/);
    const lost = deflateStreamOnFiles();
    await lost.push(piece());
    pool.fail(new Error('Killed.'));
    await expect(lost.push(piece())).rejects.toThrow(/stopped/);
    // The next one works.
    const next = deflateStreamOnFiles();
    await next.push(piece());
    expect((await next.finish()).length).toBeGreaterThan(0);
  });

  it('give the window bytes both ways, deflating and inflating none here (RT-143)', async () => {
    const width = 70;
    const height = 50;
    const alpha = Uint8ClampedArray.from(
      { length: width * height },
      (_, i) => (i * 7) % 256,
    );
    const rgba = Uint8ClampedArray.from(
      { length: width * height * 4 },
      (_, i) => (i * 13) % 256,
    );
    calls.deflate = 0;
    calls.inflate = 0;
    const mask = await pixelFileOfBytes(width, height, 1, alpha);
    const picture = await pixelFileOfBytes(width, height, 4, rgba);
    const maskBack = await pixelBytesOf(mask);
    const pictureBack = await pixelBytesOf(picture);
    expect(calls).toEqual({ deflate: 0, inflate: 0 });
    // A mask is one float a pixel, read as its alpha over black.
    expect((await readFloatTiff(mask)).samples).toBe(1);
    expect([maskBack.width, maskBack.height]).toEqual([width, height]);
    for (let p = 0; p < width * height; p++) {
      const pixel = maskBack.data.subarray(p * 4, p * 4 + 4);
      expect([...pixel]).toEqual([0, 0, 0, alpha[p]]);
    }
    expect([...pictureBack.data]).toEqual([...rgba]);
    await expect(pixelFileOfBytes(width, height, 4, alpha)).rejects.toThrow(
      /size/,
    );
  });

  it('keep floats read at their depth as they are, colors in the working space (P2)', async () => {
    const width = 40;
    const height = 300;
    const rgba = Float32Array.from(
      { length: width * height * 4 },
      (_, i) => ((i * 37) % 997) / 400 - 0.1,
    );
    const coverage = Float32Array.from(
      { length: width * height },
      (_, i) => (i % 65536) / 65535,
    );
    calls.deflate = 0;
    // Already the working space: every float as it was.
    const plain = await pixelFileOfFloats({
      width,
      height,
      samples: 4,
      data: rgba,
    });
    expect(sameBits((await readPixelFile(plain)).data, rgba)).toBe(true);
    const mask = await pixelFileOfFloats({
      width,
      height,
      samples: 1,
      data: coverage,
    });
    const maskBack = await readPixelFile(mask);
    expect(maskBack.samples).toBe(1);
    expect(sameBits(maskBack.data, coverage)).toBe(true);
    // From a profile and linear light: as the working space has them.
    const profile = writeIcc(RGB_SPACES['adobe-rgb']);
    for (const given of [{ profile }, { linear: true }]) {
      const file = await pixelFileOfFloats({
        width,
        height,
        samples: 4,
        data: rgba,
        ...given,
      });
      const meant = toWorkingSpace({ width, height, data: rgba, ...given });
      expect(sameBits((await readPixelFile(file)).data, meant.data)).toBe(true);
    }
    expect(calls.deflate).toBe(0);
    await expect(
      pixelFileOfFloats({ width, height, samples: 4, data: coverage }),
    ).rejects.toThrow(/size/);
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
