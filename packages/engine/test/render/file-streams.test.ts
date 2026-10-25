import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';

import { deflate, inflateFile } from '../../src/codecs/deflate';
import { encodePng8 } from '../../src/codecs/png8';
import { decodeTiff, encodeDeepTiff, encodeTiff } from '../../src/codecs/tiff';
import { pdfxFor } from '../../src/color/pdfx';
import { writeCmykPdf } from '../../src/render/export/pdf-file';
import {
  deflateOnFiles,
  inflateOnFiles,
  tiffBytesOf,
} from '../../src/render/files';
import { fileThreads } from './file-threads';

/*
 * Every Deflate on a file of any size runs on the file workers (here Node
 * threads, `file-threads.ts`): a TIFF's strips and a ZIP's files the window
 * opens, a palette PNG's and a PDF's one stream. On this thread, the window
 * or the render worker, the platform's streams throw: they'd hold it for
 * seconds. What comes out is byte for byte what this thread made before.
 */

const threads = fileThreads(3);

afterAll(() => threads.close());
afterEach(() => vi.unstubAllGlobals());

class NoStream {
  constructor() {
    throw new Error('This thread deflated or inflated a file.');
  }
}

/** From here on, this thread can't deflate or inflate. */
function noStreamsHere() {
  vi.stubGlobal('CompressionStream', NoStream);
  vi.stubGlobal('DecompressionStream', NoStream);
}

/** Bytes that compress some, as a picture's do. */
function somewhatRandom(length: number): Uint8Array<ArrayBuffer> {
  let seed = 7;
  return Uint8Array.from({ length }, (_, i) => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return i % 5 ? (seed >> 16) & 31 : i & 255;
  });
}

const through = async (bytes: Uint8Array, stream: GenericTransformStream) =>
  new Uint8Array(
    await new Response(
      new Blob([bytes as BlobPart]).stream().pipeThrough(stream),
    ).arrayBuffer(),
  );

/** Byte for byte, quickly: `toEqual` walks a big array slowly. */
function same(a: ArrayLike<number>, b: ArrayLike<number>): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

const bytesOf = async (blob: Blob | null) =>
  new Uint8Array(await (blob as Blob).arrayBuffer());

/** A picture of floats, for files of more than one strip. */
function floatPicture(width: number, height: number) {
  const data = new Float32Array(width * height * 4);
  for (let p = 0; p < width * height; p++) {
    data.set(
      [
        ((p % width) * 7) / (width * 7),
        ((p * 13) % 997) / 997,
        Math.floor(p / width) / height,
        p % 11 ? 1 : 0.5,
      ],
      p * 4,
    );
  }
  return { width, height, data };
}

describe('Deflate on the file workers', () => {
  it('inflates a zlib stream and a ZIP’s raw Deflate, none of it here', async () => {
    const data = somewhatRandom(1024 * 1024 + 17);
    const zlib = await deflate(data);
    const raw = await through(data, new CompressionStream('deflate-raw'));
    noStreamsHere();
    expect(
      same(
        await bytesOf(await inflateOnFiles(new Blob([zlib as BlobPart]))),
        data,
      ),
    ).toBe(true);
    const zipped = new Blob([raw]);
    const unzipped = await inflateOnFiles(zipped, {
      raw: true,
      most: data.length,
    });
    expect(same(await bytesOf(unzipped), data)).toBe(true);
    // Past its size, as a deflate bomb: stopped, no file.
    expect(
      await inflateOnFiles(zipped, { raw: true, most: data.length - 1 }),
    ).toBeNull();
    await expect(inflateOnFiles(new Blob(['not deflate']))).rejects.toThrow();
  });

  it('inflates as this thread did, stopping past its size', async () => {
    const data = somewhatRandom(100_000);
    const raw = new Blob([
      await through(data, new CompressionStream('deflate-raw')),
    ]);
    expect(same(await bytesOf(await inflateFile(raw, true)), data)).toBe(true);
    expect(await inflateFile(raw, true, data.length - 1)).toBeNull();
    expect((await inflateFile(raw, true, data.length))?.size).toBe(data.length);
  });

  it('deflates the very bytes this thread did, handing them over', async () => {
    const data = somewhatRandom(1024 * 1024);
    const alone = await deflate(data);
    const part = data.subarray(0, 1000);
    const partAlone = await deflate(part);
    noStreamsHere();
    const given = data.slice();
    expect(same(await deflateOnFiles(given), alone)).toBe(true);
    // Handed over: this thread no longer has them.
    expect(given.length).toBe(0);
    // A part of a buffer goes as a copy: the caller's stay.
    expect(same(await deflateOnFiles(part), partAlone)).toBe(true);
    expect(part.length).toBe(1000);
  });

  it('reads a Deflate TIFF strip by strip, the pixels this thread read', async () => {
    // Many strips (about 256 KB each), more than the threads.
    const file = await encodeDeepTiff(floatPicture(300, 700), { bits: 16 });
    const alone = await decodeTiff(file, (bytes) =>
      through(bytes, new DecompressionStream('deflate')),
    );
    const plain = encodeTiff(
      { data: new Uint8ClampedArray(8 * 4).fill(200), width: 4, height: 2 },
      72,
    );
    noStreamsHere();
    const read = await tiffBytesOf(new Blob([file as BlobPart]));
    expect([read.width, read.height]).toEqual([300, 700]);
    expect(same(read.data, alone.data)).toBe(true);
    // One without Deflate reads as before.
    const flat = await tiffBytesOf(new Blob([plain as BlobPart]));
    expect([...flat.data.subarray(0, 4)]).toEqual([200, 200, 200, 200]);
  });

  it('makes a palette PNG and a CMYK PDF byte for byte as this thread did', async () => {
    const [width, height] = [320, 240];
    const data = new Uint8ClampedArray(width * height * 4);
    for (let p = 0; p < width * height; p++) {
      data.set([(p * 3) & 255, (p >> 4) & 255, 90, p % 7 ? 255 : 0], p * 4);
    }
    const options = { colors: 64, dither: true };
    const png = await encodePng8({ data, width, height }, options);
    const ink = somewhatRandom(width * height * 4);
    const pdfx = pdfxFor({}, 'Flyer', Date.UTC(2026, 9, 25), {
      version: 'X-1a',
    });
    const pdf = await bytesOf(
      await writeCmykPdf({ ink: ink.slice(), width, height }, 300, pdfx),
    );
    noStreamsHere();
    const pooled = await encodePng8(
      { data, width, height },
      options,
      deflateOnFiles,
    );
    expect(same(pooled, png)).toBe(true);
    const pooledPdf = await writeCmykPdf(
      { ink, width, height },
      300,
      pdfx,
      deflateOnFiles,
    );
    expect(same(await bytesOf(pooledPdf), pdf)).toBe(true);
  });
});
