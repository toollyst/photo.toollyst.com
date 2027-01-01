import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { reduceNoise } from '../../src/filters/detail';
import { grainNoise } from '../../src/filters/grain';
import { smallBlur } from '../../src/filters/small-blur';
import type { RenderContext } from '../../src/layers/define';
import { renderDenoise } from '../../src/layers/denoise/render';
import { denoise } from '../../src/layers/denoise/spec';
import { renderGrain } from '../../src/layers/grain/render';
import { grain } from '../../src/layers/grain/spec';
import { renderNoiseReduction } from '../../src/layers/noise-reduction/render';
import { noiseReduction } from '../../src/layers/noise-reduction/spec';
import { renderSharpen } from '../../src/layers/sharpen/render';
import { sharpen } from '../../src/layers/sharpen/spec';
import { AT_ONCE } from '../../src/render/bands';
import { normalizeProps } from '../../src/schema';

/** A photo a model has cleaned, narrower than a real one: its bytes are all there. */
const CLEANED = { width: 2600, height: 2400 };
const cleaned = vi.hoisted(() => ({ whole: new Uint8ClampedArray() }));
vi.mock('../../src/render/models/redraw/redrawing', async (original) => ({
  ...(await original<object>()),
  redrawnOf: async () => CLEANED,
  tellRedrawn: () => {},
}));
vi.mock('../../src/filters/small-blur', async (original) => {
  const own = await original<typeof import('../../src/filters/small-blur')>();
  return { ...own, smallBlur: vi.fn(own.smallBlur) };
});
vi.mock('../../src/filters/grain', async (original) => {
  const own = await original<typeof import('../../src/filters/grain')>();
  return { ...own, grainNoise: vi.fn(own.grainNoise) };
});
vi.mock('../../src/render/models/model-pictures', async (original) => ({
  ...(await original<object>()),
  isWhole: () => true,
  wholeOf: async () => cleaned.whole,
}));

/*
 * What a dense screen shows of a photo at 100 % is a part of more than four
 * million pixels, past what a layer draws at once (S-26).
 */

/** A canvas of real bytes, for pixels copied as they are. */
class StandInCanvas {
  readonly data: Uint8ClampedArray;
  constructor(
    readonly width: number,
    readonly height: number,
  ) {
    this.data = new Uint8ClampedArray(width * height * 4);
  }
  close() {}
  getContext() {
    const { data, width, height } = this;
    const row = (x: number, y: number) => (y * width + x) * 4;
    return {
      createImageData: (w: number, h: number) => ({
        data: new Uint8ClampedArray(w * h * 4),
        width: w,
        height: h,
      }),
      /** Scaled, it is left out: no test here looks at that. */
      drawImage(from: StandInCanvas, dx: number, dy: number, scaled?: number) {
        if (scaled !== undefined) return;
        for (let y = Math.max(0, dy); y < height; y++) {
          const sy = y - dy;
          if (sy >= from.height) break;
          const sx = Math.max(0, -dx);
          const long = Math.min(from.width - sx, width - Math.max(0, dx));
          const start = (sy * from.width + sx) * 4;
          data.set(
            from.data.subarray(start, start + long * 4),
            row(Math.max(0, dx), y),
          );
        }
      },
      getImageData(x: number, y: number, w: number, h: number) {
        const out = new Uint8ClampedArray(w * h * 4);
        for (let j = 0; j < h; j++) {
          out.set(
            data.subarray(row(x, y + j), row(x, y + j) + w * 4),
            j * w * 4,
          );
        }
        return { data: out, width: w, height: h };
      },
      putImageData(
        image: { data: Uint8ClampedArray; width: number; height: number },
        dx: number,
        dy: number,
        _x = 0,
        from = 0,
        _w = image.width,
        rows = image.height,
      ) {
        for (let j = from; j < from + rows; j++) {
          data.set(
            image.data.subarray(j * width * 4, (j + 1) * width * 4),
            row(dx, dy + j),
          );
        }
      },
    };
  }
}

beforeEach(() => {
  vi.stubGlobal('OffscreenCanvas', StandInCanvas);
  vi.stubGlobal(
    'ImageData',
    class {
      constructor(
        readonly data: Uint8ClampedArray,
        readonly width: number,
        readonly height: number,
      ) {}
    },
  );
});
afterEach(() => vi.unstubAllGlobals());

/** A part of a photo: soft shapes with noise over them. */
function noisy(width: number, height: number): StandInCanvas {
  const picture = new StandInCanvas(width, height);
  let seed = 7;
  for (let i = 0; i < picture.data.length; i += 4) {
    const p = i / 4;
    const base =
      120 + 60 * Math.sin((p % width) / 40) * Math.cos(p / width / 55);
    for (let c = 0; c < 3; c++) {
      seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff;
      picture.data[i + c] = base + ((seed >> 16) % 50) - 25;
    }
    picture.data[i + 3] = 255;
  }
  return picture;
}

const PHOTO = { width: 6048, height: 4032 };
const LARGE = { width: 2408, height: 1868 };

/** What a layer drawing a part of the photo is told of it. */
const partOf = (x: number, y: number, once = false) =>
  ({
    scale: 1,
    check: () => {},
    status: () => {},
    part: { x, y, whole: PHOTO, overall: null, from: null, once },
  }) as unknown as RenderContext;
/** The same of its smaller copy. */
const COPY = {
  scale: 0.34,
  check: () => {},
  status: () => {},
} as unknown as RenderContext;

describe('a part of the photo larger than what is drawn at once', () => {
  it.each([
    ['luminance', { luminance: 80, color: 0 }],
    ['color', { luminance: 0, color: 50 }],
  ])('has its %s noise reduced as the whole photo has', async (_, values) => {
    const input = noisy(LARGE.width, LARGE.height);
    expect(LARGE.width * LARGE.height).toBeGreaterThan(AT_ONCE);
    const props = normalizeProps(noiseReduction.props, values);
    const drawn = (await renderNoiseReduction(
      input as unknown as ImageBitmap,
      props,
      partOf(1200, 700),
    )) as unknown as StandInCanvas;
    const right = input.data.slice();
    reduceNoise(right, LARGE.width, LARGE.height, props, PHOTO);
    let sum = 0;
    let most = 0;
    for (let i = 0; i < right.length; i++) {
      const off = Math.abs(right[i] - drawn.data[i]);
      sum += off;
      most = Math.max(most, off);
    }
    expect(sum / right.length).toBeLessThan(0.01);
    expect(most).toBeLessThanOrEqual(1);
  });

  it.each([
    {
      name: 'sharpened',
      draw: (input: StandInCanvas, amount: number, how: RenderContext) =>
        renderSharpen(
          input as unknown as ImageBitmap,
          normalizeProps(sharpen.props, { amount, radius: 1 }),
          how,
        ),
      worked: smallBlur,
    },
    {
      name: 'grained',
      draw: (input: StandInCanvas, amount: number, how: RenderContext) =>
        renderGrain(
          input as unknown as ImageBitmap,
          normalizeProps(grain.props, { amount, size: 2 }),
          how,
        ),
      worked: grainNoise,
    },
  ])(
    'is $name at once, its work kept for the next amount beside the copy’s',
    async ({ draw, worked }) => {
      const seen = noisy(LARGE.width, LARGE.height);
      const copy = noisy(600, 400);
      const times = vi.mocked(worked).mock.calls;
      times.length = 0;
      await draw(seen, 40, partOf(1200, 700));
      expect(times).toHaveLength(1);
      // The drag rests: the copy is drawn, and a piece round what is seen.
      await draw(copy, 40, COPY);
      await draw(noisy(300, 200), 40, partOf(100, 100, true));
      expect(times).toHaveLength(3);
      await draw(seen, 55, partOf(1200, 700));
      await draw(copy, 55, COPY);
      expect(times).toHaveLength(3);
    },
  );

  it('has what a model cleaned of it, not of another part', async () => {
    cleaned.whole = new Uint8ClampedArray(
      CLEANED.width * CLEANED.height * 3,
    ).map((_, i) => (i * 7) % 251);
    const at = { x: 137, y: 411 };
    const drawn = (await renderDenoise(
      noisy(LARGE.width, LARGE.height) as unknown as ImageBitmap,
      normalizeProps(denoise.props, { strength: 100 }),
      partOf(at.x, at.y),
    )) as unknown as StandInCanvas;
    for (const [x, y] of [
      [0, 0],
      [2407, 3],
      [900, 1867],
    ]) {
      const from = ((at.y + y) * CLEANED.width + at.x + x) * 3;
      expect([
        ...drawn.data.subarray((y * LARGE.width + x) * 4).subarray(0, 3),
      ]).toEqual([...cleaned.whole.subarray(from, from + 3)]);
    }
  });
});
