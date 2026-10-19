import { byteOfLinear } from './color-space';

/*
 * A camera RAW's linear pixels (16-bit RGB, the camera's white balance and
 * sRGB primaries, as LibRaw gives them) as the 8-bit sRGB picture the editor
 * opens: brought up so the brightest ordinary light sits near white (never
 * down), highlights rolled off softly instead of clipping, each pixel's hue
 * kept (its channels scaled together), then sRGB encoded. Pure.
 */

export type RawPixels = {
  width: number;
  height: number;
  /** RGB, 3 values a pixel, 0–65535 in linear light. */
  data: Uint16Array;
};

/** Which share of the picture may be brighter than where the roll-off ends. */
const BRIGHTEST = 0.005;
/** Where the brightest ordinary light is brought to, before the roll-off. */
const TARGET = 0.9;
/** At most three stops up. */
const MAX_GAIN = 8;
/** Where the highlights start to roll off, in linear light. */
const KNEE = 0.8;

/** The gain that brings all but the brightest half percent to `TARGET`. */
export function rawGain({ data }: RawPixels): number {
  const bins = new Uint32Array(4096);
  const count = Math.floor(data.length / 3);
  if (!count) return 1;
  for (let i = 0; i < count * 3; i += 3) {
    bins[Math.max(data[i], data[i + 1], data[i + 2]) >> 4]++;
  }
  let above = 0;
  let bin = bins.length - 1;
  while (bin > 0 && above + bins[bin] <= count * BRIGHTEST) {
    above += bins[bin];
    bin--;
  }
  const bright = ((bin + 1) * 16) / 65535;
  return Math.min(MAX_GAIN, Math.max(1, TARGET / bright));
}

/** Linear light past the knee rolled off towards 1, smoothly. */
export const rollOff = (value: number) =>
  value <= KNEE
    ? value
    : KNEE + (1 - KNEE) * (1 - Math.exp(-(value - KNEE) / (1 - KNEE)));

/**
 * The RAW's pixels as RGBA bytes. `exposure` (stops) on top of the
 * automatic gain.
 */
export function developRaw(
  raw: RawPixels,
  { exposure = 0 }: { exposure?: number } = {},
): Uint8ClampedArray {
  const gain = (rawGain(raw) * 2 ** exposure) / 65535;
  const { data } = raw;
  const count = raw.width * raw.height;
  const out = new Uint8ClampedArray(count * 4);
  for (let p = 0; p < count; p++) {
    let r = data[p * 3] * gain;
    let g = data[p * 3 + 1] * gain;
    let b = data[p * 3 + 2] * gain;
    const top = Math.max(r, g, b);
    if (top > KNEE) {
      const scale = rollOff(top) / top;
      r *= scale;
      g *= scale;
      b *= scale;
    }
    out[p * 4] = byteOfLinear(r);
    out[p * 4 + 1] = byteOfLinear(g);
    out[p * 4 + 2] = byteOfLinear(b);
    out[p * 4 + 3] = 255;
  }
  return out;
}
