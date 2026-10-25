import { floatsOfBytes, writeFloatTiff } from '@photo/engine';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { pixelFileData, pixelFileOf } from '../../src/shared/lib/pixel-file';

/*
 * The window reads the pixel files the render worker makes (a mask for
 * measuring a selection, its bounds, a Photoshop file's channels) and
 * writes the assets the app keeps. A float TIFF's Deflate takes seconds
 * for a large picture, so the window hands it to the engine's file workers
 * (`renderEngine`) and inflates or deflates none itself (RT-143): here the
 * platform's streams throw.
 */

const engine = vi.hoisted(() => ({
  readPixelFile: vi.fn(),
  writePixelFile: vi.fn(),
}));

vi.mock('@photo/engine', async (original) => ({
  ...(await original<typeof import('@photo/engine')>()),
  renderEngine: engine,
}));

/** The bit of ImageData the reader makes, where Node has none. */
class NodeImageData {
  constructor(
    readonly data: Uint8ClampedArray,
    readonly width: number,
    readonly height: number,
  ) {}
}

class NoStream {
  constructor() {
    throw new Error('The window deflated or inflated a pixel file.');
  }
}

afterEach(() => {
  vi.unstubAllGlobals();
  engine.readPixelFile.mockReset();
  engine.writePixelFile.mockReset();
});

describe('a pixel file in the window', () => {
  it('is read by the file workers, never inflated here', async () => {
    const file = await writeFloatTiff({
      width: 2,
      height: 1,
      data: floatsOfBytes([0, 0, 0, 255, 9, 9, 9, 9]),
    });
    vi.stubGlobal('ImageData', NodeImageData);
    vi.stubGlobal('DecompressionStream', NoStream);
    vi.stubGlobal('CompressionStream', NoStream);
    const bytes = Uint8ClampedArray.from([0, 0, 0, 255, 9, 9, 9, 9]);
    engine.readPixelFile.mockResolvedValue({
      width: 2,
      height: 1,
      data: bytes,
    });
    const { width, height, data } = await pixelFileData(file);
    expect(engine.readPixelFile).toHaveBeenCalledWith(file);
    expect([width, height]).toEqual([2, 1]);
    expect(data).toBe(bytes);
  });

  it('is written by the file workers, a mask one a pixel, the bytes left as they were', async () => {
    vi.stubGlobal('DecompressionStream', NoStream);
    vi.stubGlobal('CompressionStream', NoStream);
    const written = new Blob(['tiff']);
    engine.writePixelFile.mockResolvedValue(written);
    const alpha = Uint8ClampedArray.from([1, 2, 3, 4]);
    expect(
      await pixelFileOf({ width: 2, height: 2, data: alpha, samples: 1 }),
    ).toBe(written);
    const [asked] = engine.writePixelFile.mock.calls[0];
    expect(asked).toMatchObject({ width: 2, height: 2, samples: 1 });
    expect([...asked.data]).toEqual([1, 2, 3, 4]);
    // Handed over is a copy: the caller's bytes stay.
    expect(asked.data).not.toBe(alpha);
    expect([...alpha]).toEqual([1, 2, 3, 4]);
  });
});
