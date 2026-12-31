import {
  developRawFloats,
  packRawPixels,
  type RawDevelop,
  type RawPixels,
} from '../../core/color/raw-develop';
import { setAsset } from '../assets';

/*
 * Worker only. What the Camera RAW layer is benched and compared with
 * (`bench.ts`): a made-up camera's linear 16-bit picture kept as an asset,
 * as the editor keeps a RAW's; and its develop worked out in floats on the
 * CPU (`developRawFloats`), what the GPU engine must give (`exact-layers`).
 * 768 × 512, so the bench's sizes read it at whole ratios (1536 × 1024 one
 * pixel for two, 384 × 256 the mean of 2 × 2). Smooth color ramps, the
 * right side bright enough to be rolled off.
 */

const BENCH_RAW = 'bench-raw';

let pixels: RawPixels | null = null;
let blob: Blob | null = null;

function benchRaw(): RawPixels {
  if (pixels) return pixels;
  const width = 768;
  const height = 512;
  const data = new Uint16Array(width * height * 3);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const u = x / (width - 1);
      const v = y / (height - 1);
      const at = (y * width + x) * 3;
      const light = 0.02 + 0.7 * u * u;
      data[at] = Math.round(65535 * Math.min(1, light * (0.6 + 0.6 * v)));
      data[at + 1] = Math.round(65535 * Math.min(1, light * (0.9 - 0.3 * v)));
      data[at + 2] = Math.round(65535 * Math.min(1, light * (0.4 + 0.5 * u)));
    }
  }
  pixels = { width, height, data };
  return pixels;
}

/** Lets the worker hold what the RAW layer is benched with. */
export function holdRawAssets(kind: string) {
  if (kind !== 'raw') return;
  blob ??= new Blob([packRawPixels(benchRaw())]);
  setAsset(BENCH_RAW, blob);
}

/** The RAW layer's camera data, besides its numbers. */
export const RAW_GIVEN: Record<string, Record<string, unknown>> = {
  raw: { linear: BENCH_RAW },
};

/** The RAW layer's develop in floats, case by case (`bench.ts`'s `exactLayers`). */
export const RAW_PICTURES: Record<
  string,
  {
    cases: Record<string, unknown>[];
    picture: (
      props: Record<string, unknown>,
      source: Float32Array,
      width: number,
      height: number,
    ) => Float32Array;
  }
> = {
  raw: {
    cases: [
      {},
      { auto: false, exposure: 2, temperature: -60, tint: 30, highlights: -80 },
      { exposure: -1, highlights: 100, temperature: 70 },
    ],
    picture: (
      props: Record<string, unknown>,
      _source: Float32Array,
      width: number,
      height: number,
    ) => developRawFloats(benchRaw(), props as RawDevelop, { width, height }),
  },
};
