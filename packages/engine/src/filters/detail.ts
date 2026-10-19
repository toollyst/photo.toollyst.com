import { boxBlur } from '../core/box-blur';
import { guidedFilter } from '../retouch/guided-filter';

/*
 * Lightroom's Detail panel by hand. Sharpening: an unsharp mask whose
 * Detail limits how far an edge may overshoot (100: none, a plain unsharp
 * mask; lower: halos held back while fine texture still sharpens) and
 * whose Masking keeps it to edges (0: everywhere; higher: only where the
 * picture changes strongly, smooth skin and sky left alone). Noise
 * reduction: color noise smoothed out of the two color planes along the
 * picture's edges, luminance noise smoothed out of brightness with its
 * detail and contrast kept as asked. Sizes are shares of the picture, so
 * a preview matches the full size. Pure, on RGBA bytes.
 */

export type SharpenSettings = {
  /** 0–300 %. */
  amount: number;
  /** 0–255: differences smaller than this are left alone. */
  threshold: number;
  /** 0–100: 100 lets edges overshoot freely. */
  detail: number;
  /** 0–100: 0 sharpens everywhere. */
  masking: number;
  /** How far, in pixels, an edge's sharpening reaches (the blur's radius). */
  reach?: number;
};

/** How far a sharpened value may move at `detail`, in 0–255 steps; none below 100. */
const overshoot = (detail: number) =>
  detail >= 100 ? Number.POSITIVE_INFINITY : 6 + (detail / 100) ** 2 * 120;

const gray = (data: Uint8ClampedArray, i: number) =>
  0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];

/**
 * Where the picture has edges as strong as `masking` asks, 0–1 a pixel:
 * its own changes from pixel to pixel (grain stays under the threshold),
 * spread `reach` pixels so the sides of an edge are sharpened too.
 */
function edgeMask(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  masking: number,
  reach: number,
): Float32Array {
  const mask = new Float32Array(width * height);
  const low = (masking / 100) * 60;
  const span = Math.max(4, low * 0.5);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const at = (dx: number, dy: number) =>
        gray(
          data,
          (Math.min(height - 1, Math.max(0, y + dy)) * width +
            Math.min(width - 1, Math.max(0, x + dx))) *
            4,
        );
      const gx = at(1, 0) - at(-1, 0);
      const gy = at(0, 1) - at(0, -1);
      const t = (Math.hypot(gx, gy) - low) / span;
      mask[y * width + x] = t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
    }
  }
  boxBlur(mask, width, height, Math.max(1, reach), 1);
  for (let p = 0; p < mask.length; p++) mask[p] = Math.min(1, mask[p] * 3);
  return mask;
}

/** Sharpens RGBA `data` in place from its blurred copy `blurred`. */
export function sharpenPixels(
  data: Uint8ClampedArray,
  blurred: Uint8ClampedArray,
  width: number,
  height: number,
  { amount, threshold, detail, masking, reach = 1 }: SharpenSettings,
) {
  const gain = amount / 100;
  const limit = overshoot(detail);
  const mask =
    masking > 0 ? edgeMask(data, width, height, masking, reach) : null;
  for (let p = 0; p < width * height; p++) {
    const share = mask ? mask[p] : 1;
    if (share === 0) continue;
    const i = p * 4;
    for (let c = 0; c < 3; c++) {
      const diff = data[i + c] - blurred[i + c];
      if (Math.abs(diff) < threshold) continue;
      const push = diff * gain;
      const held = Math.max(-limit, Math.min(limit, push));
      data[i + c] += held * share;
    }
  }
}

export type NoiseSettings = {
  /** 0–100: how much luminance noise goes. */
  luminance: number;
  /** 0–100: how much fine detail luminance smoothing keeps. */
  luminanceDetail: number;
  /** 0–100: how much local contrast it gives back. */
  luminanceContrast: number;
  /** 0–100: how much color noise goes. */
  color: number;
  /** 0–100: how closely color keeps to the picture's edges. */
  colorDetail: number;
  /** 0–100: how far blotches of color are evened out. */
  colorSmoothness: number;
};

/** Reduces noise in RGBA `data` (`width` × `height`) in place; alpha kept. */
export function reduceNoise(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  settings: NoiseSettings,
) {
  const { luminance, color } = settings;
  if (luminance <= 0 && color <= 0) return;
  const count = width * height;
  const y = new Float32Array(count);
  const cb = new Float32Array(count);
  const cr = new Float32Array(count);
  for (let p = 0; p < count; p++) {
    const i = p * 4;
    const r = data[i] / 255;
    const g = data[i + 1] / 255;
    const b = data[i + 2] / 255;
    y[p] = 0.299 * r + 0.587 * g + 0.114 * b;
    cb[p] = b - y[p];
    cr[p] = r - y[p];
  }
  const short = Math.min(width, height);
  let outY = y;
  let outCb = cb;
  let outCr = cr;
  if (color > 0) {
    // Color noise: the two color planes smoothed along the brightness's
    // edges; less detail lets color cross softer edges.
    const radius = Math.max(
      1,
      Math.round(short * (0.002 + (color / 100) * 0.01)),
    );
    const eps = 1e-4 + (1 - settings.colorDetail / 100) ** 2 * 0.02;
    let [fb, fr] = guidedFilter(y, [cb, cr], width, height, radius, eps);
    // Smoothness: larger blotches evened out too.
    const wide =
      (settings.colorSmoothness / 100) * short * 0.01 * (color / 100);
    if (wide >= 0.3) {
      const sb = fb.slice();
      const sr = fr.slice();
      boxBlur(sb, width, height, wide, 1);
      boxBlur(sr, width, height, wide, 1);
      const mix = settings.colorSmoothness / 200;
      fb = fb.map((v, p) => v + (sb[p] - v) * mix);
      fr = fr.map((v, p) => v + (sr[p] - v) * mix);
    }
    const share = Math.min(1, color / 50);
    outCb = cb.map((v, p) => v + (fb[p] - v) * share);
    outCr = cr.map((v, p) => v + (fr[p] - v) * share);
  }
  if (luminance > 0) {
    // Luminance noise: brightness smoothed where it is flat; more detail
    // keeps finer changes as edges.
    const radius = Math.max(
      1,
      Math.round(short * (0.002 + (luminance / 100) * 0.01)),
    );
    const strength = luminance / 100;
    const eps =
      (0.001 + (1 - settings.luminanceDetail / 100) * 0.03) *
      strength *
      strength;
    const [smooth] = guidedFilter(y, [y], width, height, radius, eps);
    const back = (settings.luminanceContrast / 100) * 0.6;
    const share = Math.min(1, strength * 2);
    outY = y.map((v, p) => {
      const s = smooth[p] + (v - smooth[p]) * back;
      return v + (s - v) * share;
    });
  }
  for (let p = 0; p < count; p++) {
    const i = p * 4;
    const r = outCr[p] + outY[p];
    const b = outCb[p] + outY[p];
    const g = (outY[p] - 0.299 * r - 0.114 * b) / 0.587;
    data[i] = r * 255 + 0.5;
    data[i + 1] = g * 255 + 0.5;
    data[i + 2] = b * 255 + 0.5;
  }
}
