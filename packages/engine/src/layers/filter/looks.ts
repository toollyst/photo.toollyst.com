/*
 * The filter layer's looks: a color matrix (saturation first), an offset,
 * then a tone line per channel (contrast round mid gray, black lifted to
 * `lift`, white to `gain`). Levels are 0–255. Both engines work a look
 * out from here: the 8-bit one through byte tables, the GPU one in
 * floats. Pure.
 */

type Triple = [number, number, number];

/** A look: a color matrix, then per-channel tone curves. */
export type Look = {
  /** 1 keeps saturation. Applied before `matrix`. */
  saturation?: number;
  /** Row-major 3×3. */
  matrix?: number[];
  offset?: Triple;
  contrast?: number;
  /** Output value for black, per channel. */
  lift?: Triple;
  /** Output value for white, per channel. */
  gain?: Triple;
};

const LUMA = [0.2126, 0.7152, 0.0722];
const GRAY = [...LUMA, ...LUMA, ...LUMA];

export const LOOKS: Record<string, Look> = {
  bw: { matrix: GRAY, contrast: 1.08 },
  noir: { matrix: GRAY, contrast: 1.45, lift: [4, 4, 4] },
  sepia: {
    matrix: [0.393, 0.769, 0.189, 0.349, 0.686, 0.168, 0.272, 0.534, 0.131],
  },
  vintage: {
    saturation: 0.75,
    offset: [12, 4, -10],
    contrast: 0.95,
    lift: [30, 22, 18],
    gain: [245, 238, 220],
  },
  film: {
    saturation: 0.9,
    contrast: 1.06,
    lift: [14, 18, 24],
    gain: [252, 246, 232],
  },
  fade: {
    saturation: 0.85,
    contrast: 0.92,
    lift: [40, 40, 40],
    gain: [235, 235, 235],
  },
  golden: { saturation: 1.1, offset: [20, 8, -18], gain: [255, 245, 225] },
  warm: { offset: [14, 4, -14] },
  cool: { offset: [-12, 0, 16] },
  vivid: { saturation: 1.35, contrast: 1.12 },
  chrome: { saturation: 1.15, contrast: 1.2, offset: [-4, 0, 6] },
  invert: { matrix: [-1, 0, 0, 0, -1, 0, 0, 0, -1], offset: [255, 255, 255] },
};

const IDENTITY = [1, 0, 0, 0, 1, 0, 0, 0, 1];

function multiply(a: number[], b: number[]): number[] {
  const out: number[] = [];
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      out.push(
        a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c],
      );
    }
  }
  return out;
}

function saturationMatrix(s: number): number[] {
  return IDENTITY.map((value, i) => (1 - s) * LUMA[i % 3] + s * value);
}

/** The look's whole color matrix, row-major: its matrix after its saturation. */
export const lookMatrix = (look: Look): number[] =>
  multiply(look.matrix ?? IDENTITY, saturationMatrix(look.saturation ?? 1));

/** The look's offset per channel, in levels. */
export const lookOffset = (look: Look): Triple => look.offset ?? [0, 0, 0];

/**
 * The look's tone line for a channel as `[k, c]`: a level `v` (after the
 * matrix) becomes `k × v + c`.
 */
export function lookLine(look: Look, channel: number): [number, number] {
  const contrast = look.contrast ?? 1;
  const lift = (look.lift ?? [0, 0, 0])[channel];
  const gain = (look.gain ?? [255, 255, 255])[channel];
  const span = (gain - lift) / 255;
  return [contrast * span, lift + (128 - 128 * contrast) * span];
}

/**
 * A color (levels, 0–255) through the look at `mix` (0–1), unrounded and
 * unclipped: what the GPU engine computes.
 */
export function lookColor(look: Look, rgb: readonly number[], mix: number) {
  const m = lookMatrix(look);
  const offset = lookOffset(look);
  return [0, 1, 2].map((c) => {
    const [k, base] = lookLine(look, c);
    const v = m[c * 3] * rgb[0] + m[c * 3 + 1] * rgb[1] + m[c * 3 + 2] * rgb[2];
    const toned = k * (v + offset[c]) + base;
    return rgb[c] + (toned - rgb[c]) * mix;
  });
}
