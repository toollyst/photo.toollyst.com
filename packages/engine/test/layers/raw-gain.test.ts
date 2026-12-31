import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  developRaw,
  packRawPixels,
  type RawPixels,
} from '../../src/core/color/raw-develop';
import type { RenderContext } from '../../src/layers/define';
import { setAsset } from '../../src/render/assets';

/*
 * The automatic gain of a RAW counts all its pixels (24 MP: 0.2 s): once a
 * photo, not once a move of a slider, and the picture is the same to the
 * byte.
 */

const counted = vi.hoisted(() => ({ times: 0 }));
vi.mock('../../src/core/color/raw-develop', async (original) => {
  const real =
    await original<typeof import('../../src/core/color/raw-develop')>();
  return {
    ...real,
    rawGain: (raw: RawPixels) => {
      counted.times += 1;
      return real.rawGain(raw);
    },
  };
});

let drawn: Uint8ClampedArray | null = null;
vi.mock('../../src/render/canvas', () => ({
  createCanvas: () => [
    {},
    {
      canvas: {},
      putImageData: ({ data }: ImageData) => {
        drawn = data;
      },
    },
  ],
}));
vi.stubGlobal(
  'ImageData',
  class {
    constructor(readonly data: Uint8ClampedArray) {}
  },
);

const { renderRaw } = await import('../../src/layers/raw/render');

/** A dim scene of every kind of light, its brightest pixels few. */
function scene(seed: number): RawPixels {
  const [width, height] = [64, 48];
  const data = new Uint16Array(width * height * 3);
  let value = seed;
  for (let i = 0; i < data.length; i++) {
    value = (value * 48271) % 2147483647;
    data[i] = value % (i % 997 === 0 ? 65535 : 21000 + seed * 13);
  }
  return { width, height, data };
}

const props = {
  auto: true,
  exposure: 0,
  highlights: 0,
  temperature: 0,
  tint: 0,
};
const context = { status: () => {} } as unknown as RenderContext;

afterEach(() => {
  setAsset('a', null);
  setAsset('b', null);
});

describe('Camera RAW’s automatic gain', () => {
  it('is counted once a photo, the picture the same', async () => {
    for (const [id, seed] of [
      ['a', 7],
      ['b', 1234],
    ] as const) {
      const raw = scene(seed);
      setAsset(id, new Blob([packRawPixels(raw)]));
      counted.times = 0;
      const input = { width: raw.width, height: raw.height } as ImageBitmap;
      for (const settings of [
        { exposure: -2 },
        { exposure: 0.35, temperature: 40 },
        { exposure: 0, tint: -60, highlights: -80 },
        { exposure: 1.25, auto: false },
      ]) {
        const given = { ...props, ...settings };
        await renderRaw(input, { ...given, linear: id }, context);
        expect(drawn).toEqual(developRaw(raw, given));
      }
      expect(counted.times).toBe(1);
    }
  });
});
