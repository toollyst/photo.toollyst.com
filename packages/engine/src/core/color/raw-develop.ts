import { byteOfLinear, toSrgbSigned } from './color-space';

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

/** A knee no light reaches (32-bit floats, on the GPU). */
const NO_KNEE = 1e30;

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

/** Linear light past `knee` rolled off towards 1, smoothly. */
export const rollOff = (value: number, knee = KNEE) =>
  value <= knee
    ? value
    : knee + (1 - knee) * (1 - Math.exp(-(value - knee) / (1 - knee)));

/** How a RAW is developed: Lightroom's Basic settings that need the camera's data. */
export type RawDevelop = {
  /** Stops on top of the automatic gain (or of none, with `auto` off). */
  exposure?: number;
  /** Bring the brightest ordinary light near white first (`rawGain`). */
  auto?: boolean;
  /** −100–100: warmer (red up, blue down) or cooler, from the camera's white balance. */
  temperature?: number;
  /** −100–100: magenta (green down) or green. */
  tint?: number;
  /** −100–100: down brings back what was bright, rolling off from lower; up rolls off later. */
  highlights?: number;
  /** Light past white kept as it is, not rolled off below it (a merge that keeps the light). */
  pastWhite?: boolean;
};

/** Each channel's gain for a white balance, the light kept (Rec. 709 weights). */
export function whiteBalanceGains(
  temperature = 0,
  tint = 0,
): [number, number, number] {
  const warm = (0.6 * Math.max(-100, Math.min(100, temperature))) / 100;
  const magenta = (0.4 * Math.max(-100, Math.min(100, tint))) / 100;
  const r = 2 ** warm;
  const g = 2 ** -magenta;
  const b = 2 ** -warm;
  const light = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return [r / light, g / light, b / light];
}

/** Where the roll-off starts for a Highlights value. */
export const highlightKnee = (highlights = 0) => {
  const h = Math.max(-100, Math.min(100, highlights)) / 100;
  return h < 0 ? KNEE + 0.45 * h : KNEE + 0.15 * h;
};

/**
 * How a RAW `width` × `height` is developed at `size`, worked out once for
 * all its pixels: what the CPU (`developRaw`, `developRawFloats`) and the
 * GPU (`layers/raw/gpu.ts`) both read. `gain` gives the RAW's `rawGain`,
 * asked for only with `auto` on.
 */
export function rawDevelopPlan(
  raw: { width: number; height: number },
  {
    exposure = 0,
    auto = true,
    temperature = 0,
    tint = 0,
    highlights = 0,
    pastWhite = false,
  }: RawDevelop,
  size: { width: number; height: number },
  gain: () => number,
) {
  const width = Math.max(1, Math.round(size.width));
  const height = Math.max(1, Math.round(size.height));
  // A preview reads up to 2 × 2 of the RAW's pixels for each of its own.
  const sx = raw.width / width;
  const sy = raw.height / height;
  const across = sx >= 2 ? 2 : 1;
  const down = sy >= 2 ? 2 : 1;
  const [wr, wg, wb] = whiteBalanceGains(temperature, tint);
  return {
    width,
    height,
    sx,
    sy,
    across,
    down,
    /** What the sum of the RAW's values under a pixel is multiplied by: linear light. */
    per: ((auto ? gain() : 1) * 2 ** exposure) / 65535 / (across * down),
    wr,
    wg,
    wb,
    knee: pastWhite ? NO_KNEE : highlightKnee(highlights),
  };
}

/** The linear light each channel is clipped at, developed past white: the camera's own white, `gain` its `rawGain`. */
export function rawWhite(
  { exposure = 0, auto = true, temperature = 0, tint = 0 }: RawDevelop,
  gain: number,
): [number, number, number] {
  const by = (auto ? gain : 1) * 2 ** exposure;
  const [r, g, b] = whiteBalanceGains(temperature, tint);
  return [by * r, by * g, by * b];
}

/** Develops into a new RGBA array, each channel's linear light through `encode`. */
function developInto<T extends Uint8ClampedArray | Float32Array>(
  raw: RawPixels,
  settings: RawDevelop,
  size: { width: number; height: number },
  make: (length: number) => T,
  encode: (linear: number) => number,
  opaque: number,
): T {
  const { width, height, sx, sy, across, down, per, wr, wg, wb, knee } =
    rawDevelopPlan(raw, settings, size, () => rawGain(raw));
  const { data, width: w, height: h } = raw;
  const out = make(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      for (let j = 0; j < down; j++) {
        const ry = Math.min(h - 1, Math.floor((y + (j + 0.5) / down) * sy));
        for (let i = 0; i < across; i++) {
          const rx = Math.min(w - 1, Math.floor((x + (i + 0.5) / across) * sx));
          const at = (ry * w + rx) * 3;
          r += data[at];
          g += data[at + 1];
          b += data[at + 2];
        }
      }
      r *= per * wr;
      g *= per * wg;
      b *= per * wb;
      const top = Math.max(r, g, b);
      if (top > knee) {
        const scale = rollOff(top, knee) / top;
        r *= scale;
        g *= scale;
        b *= scale;
      }
      const p = (y * width + x) * 4;
      out[p] = encode(r);
      out[p + 1] = encode(g);
      out[p + 2] = encode(b);
      out[p + 3] = opaque;
    }
  }
  return out;
}

/**
 * The RAW's pixels as RGBA bytes, `size` big (the RAW's own by default;
 * smaller, each pixel the mean of the RAW's under it, for a preview).
 */
export const developRaw = (
  raw: RawPixels,
  settings: RawDevelop = {},
  size: { width: number; height: number } = raw,
): Uint8ClampedArray<ArrayBuffer> =>
  developInto(
    raw,
    settings,
    size,
    (length) => new Uint8ClampedArray(length),
    byteOfLinear,
    255,
  );

/**
 * The same develop with nothing rounded: straight RGBA floats, sRGB
 * encoded as the GPU engine's pictures are (`Picture`), so every one of
 * the camera's 65536 levels stays apart (bytes merge the shadows'
 * thousands into a few).
 */
export const developRawFloats = (
  raw: RawPixels,
  settings: RawDevelop = {},
  size: { width: number; height: number } = raw,
): Float32Array<ArrayBuffer> =>
  developInto(
    raw,
    settings,
    size,
    (length) => new Float32Array(length),
    toSrgbSigned,
    1,
  );

/** The start of a file of a RAW's linear pixels. */
const MAGIC = 'TRAW';

/**
 * A RAW's linear pixels as a file to keep as an asset: "TRAW", the width
 * and height (32-bit, little-endian), then the 16-bit values.
 */
export function packRawPixels(raw: RawPixels): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(12 + raw.data.length * 2);
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < 4; i++) bytes[i] = MAGIC.charCodeAt(i);
  view.setUint32(4, raw.width, true);
  view.setUint32(8, raw.height, true);
  for (let i = 0; i < raw.data.length; i++) {
    view.setUint16(12 + i * 2, raw.data[i], true);
  }
  return bytes;
}

/** A file `packRawPixels` made, read back; null when it is not one. */
export function unpackRawPixels(buffer: ArrayBuffer): RawPixels | null {
  if (buffer.byteLength < 12) return null;
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < 4; i++) {
    if (bytes[i] !== MAGIC.charCodeAt(i)) return null;
  }
  const view = new DataView(buffer);
  const width = view.getUint32(4, true);
  const height = view.getUint32(8, true);
  const count = width * height * 3;
  if (!width || !height || buffer.byteLength !== 12 + count * 2) return null;
  const data = new Uint16Array(count);
  for (let i = 0; i < count; i++) data[i] = view.getUint16(12 + i * 2, true);
  return { width, height, data };
}
