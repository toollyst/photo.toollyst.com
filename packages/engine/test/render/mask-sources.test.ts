import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { gpuMaskOf } from '../../src/render/gpu/mask';
import type { Picture } from '../../src/render/gpu/picture';
import { type MaskValues, maskShape } from '../../src/render/mask/mask';

/*
 * RT-44: a mask that reads something else (a layer to clip by, a pixel
 * mask's asset) and cannot find it is an error the step shows, never a
 * mask that shows the layer everywhere. Only `mask: 'none'` shows
 * everywhere.
 */

// What the GPU masks look at in 8 bits (a canvas in a worker): a stand-in
// the size of the picture, counted.
const views = vi.hoisted(() => ({ read: 0, closed: 0 }));
vi.mock('../../src/render/gpu/model-input', () => ({
  modelViewOf: async (_device: GPUDevice, picture: Picture) => {
    views.read++;
    return {
      width: picture.width,
      height: picture.height,
      close: () => {
        views.closed++;
      },
    };
  },
  subjectMaskOf: async () => {
    throw new Error('not looked at');
  },
}));

const values = (change: Partial<MaskValues>): MaskValues => ({
  mask: 'none',
  maskArea: { x: 0, y: 0, width: 1, height: 1 },
  maskLine: { x1: 0, y1: 0, x2: 1, y2: 1 },
  maskStrokes: [],
  maskLayer: '',
  maskPath: [],
  maskImage: '',
  maskSelection: null,
  maskFeather: 0,
  maskInvert: false,
  ...change,
});

const size = { width: 4, height: 3 };

/** A canvas that draws nothing: enough to reach what a mask reads. */
class Blank {
  constructor(
    readonly width: number,
    readonly height: number,
  ) {}
  getContext() {
    return new Proxy({}, { get: () => () => {} });
  }
}
const nothing = async () => null;
const noPixels = (): Promise<ImageBitmap> => {
  throw new Error('not read');
};

describe('a mask whose source is missing', () => {
  it('shows everywhere only when there is no mask', async () => {
    await expect(
      maskShape(values({ mask: 'none' }), size, noPixels, () => {}),
    ).resolves.toBeNull();
  });

  for (const [name, change] of [
    ['a layer to clip by that is gone', { mask: 'layer', maskLayer: 'gone' }],
    ['no layer to clip by', { mask: 'layer', maskLayer: '' }],
    ['pixels that are gone', { mask: 'pixels', maskImage: 'gone' }],
    ['no pixels', { mask: 'pixels', maskImage: '' }],
  ] as const) {
    it(`is an error for ${name} (8 bits)`, async () => {
      await expect(
        maskShape(values(change), size, noPixels, () => {}, {
          clip: nothing,
          asset: nothing,
        }),
      ).rejects.toThrow(/missing/);
    });

    it(`is an error for ${name} (GPU)`, async () => {
      const input = { width: 4, height: 3 } as Picture;
      await expect(
        gpuMaskOf({} as GPUDevice, values(change), input, () => {}, {
          clip: nothing,
          asset: nothing,
        }),
      ).rejects.toThrow(/missing/);
    });
  }
});

describe('a live area that reads another layer (RT-44)', () => {
  beforeEach(() => vi.stubGlobal('OffscreenCanvas', Blank));
  afterEach(() => vi.unstubAllGlobals());

  const seen = {} as ImageBitmap;
  const sources = { clip: nothing, asset: nothing, seen, self: 'me' };

  it('draws a layer’s shape alone, an error when that layer is gone', async () => {
    const area = {
      parts: [{ op: 'add', shape: { kind: 'layer', id: 'gone' } }],
      feather: 0,
      invert: false,
    };
    await expect(
      maskShape(
        values({ mask: 'area', maskSelection: area as never }),
        size,
        noPixels,
        () => {},
        sources,
      ),
    ).rejects.toThrow(/missing/);
  });

  it('draws a layer’s shape alone on the GPU, an error when that layer is gone', async () => {
    const area = {
      parts: [{ op: 'add', shape: { kind: 'layer', id: 'gone' } }],
      feather: 0,
      invert: false,
    };
    await expect(
      gpuMaskOf(
        {} as GPUDevice,
        values({ mask: 'area', maskSelection: area as never }),
        { width: 4, height: 3 } as Picture,
        () => {},
        {
          clip: nothing,
          asset: nothing,
          self: 'me',
          seen: { width: 4, height: 3 } as Picture,
        },
      ),
    ).rejects.toThrow(/missing/);
  });

  it('reads what the shapes look at in 8 bits once, and lets it go (GPU)', async () => {
    views.read = 0;
    views.closed = 0;
    const area = {
      parts: [{ op: 'add', shape: { kind: 'layer', id: 'gone' } }],
      feather: 0,
      invert: false,
    };
    await gpuMaskOf(
      {} as GPUDevice,
      values({ mask: 'area', maskSelection: area as never }),
      { width: 4, height: 3 } as Picture,
      () => {},
      {
        clip: nothing,
        asset: nothing,
        self: 'me',
        seen: { width: 4, height: 3 } as Picture,
        own: { width: 4, height: 3 } as Picture,
      },
    ).catch(() => {});
    // What it looks at, and what the layer drew (a live area may sample it).
    expect(views.read).toBe(2);
    expect(views.closed).toBe(2);
  });

  it('reads nothing for a shape that looks at no pixels (GPU)', async () => {
    views.read = 0;
    await gpuMaskOf(
      {} as GPUDevice,
      values({ mask: 'layer', maskLayer: 'gone' }),
      { width: 4, height: 3 } as Picture,
      () => {},
      {
        clip: nothing,
        asset: nothing,
        own: { width: 4, height: 3 } as Picture,
      },
    ).catch(() => {});
    expect(views.read).toBe(0);
  });

  it('is an error when it has no area', async () => {
    await expect(
      maskShape(
        values({ mask: 'area', maskSelection: null }),
        size,
        noPixels,
        () => {},
        sources,
      ),
    ).rejects.toThrow(/missing/);
  });

  it('looks at the layer a shape was sampled from, an error when it is gone', async () => {
    const area = {
      parts: [
        {
          op: 'add',
          shape: {
            kind: 'color',
            x: 0.5,
            y: 0.5,
            tolerance: 10,
            contiguous: false,
            from: 'gone',
          },
        },
      ],
      feather: 0,
      invert: false,
    };
    await expect(
      maskShape(
        values({ mask: 'area', maskSelection: area as never }),
        size,
        noPixels,
        () => {},
        sources,
      ),
    ).rejects.toThrow(/missing/);
  });
});
