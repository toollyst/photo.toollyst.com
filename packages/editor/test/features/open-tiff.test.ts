import { decodeTiff } from '@photo/engine';
import { encodeDeepTiff } from '@photo/engine/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { tiffToPng } from '../../src/features/open-photo/lib/tiff';
import { noStreams } from '../file-workers';

/*
 * A TIFF the person opens is read by the render worker, its Deflate
 * strips inflated by the file workers (RT-143's follow-up): a large one
 * held the window for seconds. Here the window's streams throw.
 */

vi.mock('@photo/engine', async (original) => {
  const engine = await original<typeof import('@photo/engine')>();
  const { fileWorkers } = await import('../file-workers');
  return { ...engine, renderEngine: fileWorkers(engine) };
});

/** The bit of ImageData the canvas takes, where Node has none. */
class NodeImageData {
  constructor(
    readonly data: Uint8ClampedArray,
    readonly width: number,
    readonly height: number,
  ) {}
}

/** What is drawn on the canvas the PNG is made of. */
let drawn: NodeImageData | null = null;

class NodeCanvas {
  constructor(
    readonly width: number,
    readonly height: number,
  ) {}
  getContext() {
    return {
      putImageData: (pixels: NodeImageData) => {
        drawn = pixels;
      },
    };
  }
  async convertToBlob(options: { type: string }) {
    return new Blob(['png'], { type: options.type });
  }
}

afterEach(() => {
  vi.unstubAllGlobals();
  drawn = null;
});

describe('opening a TIFF', () => {
  it('inflates none of it on the window, the pixels as the engine reads them', async () => {
    const [width, height] = [200, 400];
    const data = new Float32Array(width * height * 4);
    for (let i = 0; i < data.length; i++) data[i] = ((i * 37) % 101) / 100;
    // 16 bits, Deflate, several strips.
    const file = await encodeDeepTiff({ width, height, data }, { bits: 16 });
    const alone = await decodeTiff(
      file,
      async (bytes) =>
        new Uint8Array(
          await new Response(
            new Blob([bytes as BlobPart])
              .stream()
              .pipeThrough(new DecompressionStream('deflate')),
          ).arrayBuffer(),
        ),
    );
    vi.stubGlobal('ImageData', NodeImageData);
    vi.stubGlobal('OffscreenCanvas', NodeCanvas);
    noStreams();
    const { blob } = await tiffToPng(
      new Blob([file as BlobPart], { type: 'image/tiff' }),
    );
    expect(blob.type).toBe('image/png');
    expect([drawn?.width, drawn?.height]).toEqual([width, height]);
    // Byte for byte (a loop: `toEqual` walks a big array slowly).
    const got = drawn?.data ?? new Uint8ClampedArray(0);
    expect(got.length).toBe(alone.data.length);
    expect(got.every((value, i) => value === alone.data[i])).toBe(true);
  });
});
