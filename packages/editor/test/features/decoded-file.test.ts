import { renderEngine } from '@photo/engine';
import {
  encodeDeepTiff,
  encodeExr,
  openedBytesOf,
} from '@photo/engine/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  decodedToPng,
  isDecodedHere,
} from '../../src/features/open-photo/lib/decoded-file';
import { noStreams } from '../file-workers';

/*
 * A TIFF or OpenEXR the person opens is read by the render worker at its
 * own depth, its Deflate pieces inflated by the file workers (RT-143's
 * follow-up): a large one held the window for seconds. Here the window's
 * streams throw. The photo is that picture in 8 bits until the 32-bit
 * engine, and keeps the bits the file had (docs/high-bit-pipeline.md, P2).
 */

vi.mock('@photo/engine', async (original) => {
  const engine = await original<typeof import('@photo/engine')>();
  const { fileWorkers } = await import('../file-workers');
  return { ...engine, renderEngine: fileWorkers() };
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

/** Inflated here, before any stub: what the engine reads on its own. */
const inflate = async (bytes: Uint8Array) =>
  new Uint8Array(
    await new Response(
      new Blob([bytes as BlobPart])
        .stream()
        .pipeThrough(new DecompressionStream('deflate')),
    ).arrayBuffer(),
  );

describe('opening a file the browser can’t decode', () => {
  it('knows TIFF and OpenEXR by type or name', () => {
    const file = (name: string, type = '') => new File([], name, { type });
    expect(isDecodedHere(file('scan.TIF'))).toBe(true);
    expect(isDecodedHere(file('x', 'image/tiff'))).toBe(true);
    expect(isDecodedHere(file('render.exr'))).toBe(true);
    expect(isDecodedHere(file('x', 'image/x-exr'))).toBe(true);
    expect(isDecodedHere(file('photo.png', 'image/png'))).toBe(false);
  });

  for (const kind of ['TIFF', 'OpenEXR'] as const) {
    it(`inflates none of a ${kind} on the window, its pixels and bits as the engine reads them`, async () => {
      const [width, height] = [200, 400];
      const data = new Float32Array(width * height * 4);
      for (let i = 0; i < data.length; i++) data[i] = ((i * 37) % 101) / 100;
      // Deflate in several strips or blocks.
      const file =
        kind === 'TIFF'
          ? await encodeDeepTiff({ width, height, data }, { bits: 16 })
          : await encodeExr({ width, height, data });
      const alone = await openedBytesOf(file, inflate);
      vi.stubGlobal('ImageData', NodeImageData);
      vi.stubGlobal('OffscreenCanvas', NodeCanvas);
      noStreams();
      const { blob, bits } = await decodedToPng(
        new Blob([file as BlobPart], { type: 'image/tiff' }),
      );
      expect(blob.type).toBe('image/png');
      expect(bits).toBe(16);
      expect([drawn?.width, drawn?.height]).toEqual([width, height]);
      // Byte for byte (a loop: `toEqual` walks a big array slowly).
      const got = drawn?.data ?? new Uint8ClampedArray(0);
      expect(got.length).toBe(alone.data.length);
      expect(got.every((value, i) => value === alone.data[i])).toBe(true);
    });
  }

  it('passes on what of the file did not come in', async () => {
    vi.stubGlobal('ImageData', NodeImageData);
    vi.stubGlobal('OffscreenCanvas', NodeCanvas);
    const skipped = ['the file’s other parts (only its first picture came in)'];
    const decode = vi.spyOn(renderEngine, 'decodePicture').mockResolvedValue({
      width: 1,
      height: 1,
      data: new Uint8ClampedArray(4),
      bits: 16,
      skipped,
    });
    try {
      const opened = await decodedToPng(new Blob(['exr']));
      expect(opened.skipped).toEqual(skipped);
    } finally {
      decode.mockRestore();
    }
  });
});
