import { boxBlur } from '../core/pixels/box-blur';
import { guidedFilter } from '../retouch/guided-filter';

/*
 * Lightroom's Detail panel by hand. Sharpening: an unsharp mask whose
 * Detail limits how far an edge may overshoot (100: none, a plain unsharp
 * mask; lower: halos held back while fine texture still sharpens) and
 * whose Masking keeps it to edges (0: everywhere; higher: only where the
 * picture changes strongly, smooth skin and sky left alone). Noise
 * reduction: color noise smoothed out of the two color planes along the
 * picture's edges, luminance noise smoothed out of brightness with its
 * detail and contrast kept as asked. Smart Sharpen's Reduce Noise and
 * Shadows/Highlights fades hold the sharpening back where asked. Sizes are shares of the picture, so
 * a preview matches the full size. Pure, on RGBA bytes (sharpening also
 * on floats in the same 0–255 units, to work it out exactly).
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
  /** 0–100: how much of the sharpening's finest grain is smoothed away (Smart Sharpen's Reduce Noise). */
  noise?: number;
  /** 0–100: how much less the shadows are sharpened (Smart Sharpen's Shadows › Fade Amount). */
  shadowFade?: number;
  /** 0–100: how far up from black counts as shadow (Tonal Width). */
  shadowTone?: number;
  /** 0–100: how much less the highlights are sharpened. */
  highlightFade?: number;
  /** 0–100: how far down from white counts as highlight. */
  highlightTone?: number;
};

/** How far a sharpened value may move at `detail`, in 0–255 steps; none below 100. */
const overshoot = (detail: number) =>
  detail >= 100 ? Number.POSITIVE_INFINITY : 6 + (detail / 100) ** 2 * 120;

const gray = (data: Uint8ClampedArray | Float32Array, i: number) =>
  0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];

/**
 * Where the picture has edges as strong as `masking` asks, 0–1 a pixel:
 * its own changes from pixel to pixel (grain stays under the threshold),
 * spread `reach` pixels so the sides of an edge are sharpened too.
 */
function edgeMask(
  data: Uint8ClampedArray | Float32Array,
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

/**
 * How much of the sharpening each pixel keeps after the shadows' and
 * highlights' fades, 0–1, judged on the brightness round it (`reach`).
 */
function toneShares(
  data: Uint8ClampedArray | Float32Array,
  width: number,
  height: number,
  reach: number,
  {
    shadowFade = 0,
    shadowTone = 50,
    highlightFade = 0,
    highlightTone = 50,
  }: SharpenSettings,
): Float32Array | null {
  if (shadowFade <= 0 && highlightFade <= 0) return null;
  const light = new Float32Array(width * height);
  for (let p = 0; p < light.length; p++) light[p] = gray(data, p * 4);
  boxBlur(light, width, height, Math.max(1, reach * 2), 1);
  const dark = Math.max(1, (shadowTone / 100) * 255);
  const bright = Math.max(1, (highlightTone / 100) * 255);
  for (let p = 0; p < light.length; p++) {
    const inShadow = Math.max(0, 1 - light[p] / dark);
    const inLight = Math.max(0, 1 - (255 - light[p]) / bright);
    light[p] = Math.max(
      0,
      1 - (shadowFade / 100) * inShadow - (highlightFade / 100) * inLight,
    );
  }
  return light;
}

/** Sharpens RGBA `data` in place from its blurred copy `blurred` (bytes or floats). */
export function sharpenPixels(
  data: Uint8ClampedArray | Float32Array,
  blurred: Uint8ClampedArray | Float32Array,
  width: number,
  height: number,
  settings: SharpenSettings,
) {
  const { amount, threshold, detail, masking, reach = 1, noise = 0 } = settings;
  const gain = amount / 100;
  const limit = overshoot(detail);
  const mask =
    masking > 0 ? edgeMask(data, width, height, masking, reach) : null;
  const tones = toneShares(data, width, height, reach, settings);
  // What each channel would gain, its finest grain smoothed when asked.
  const diffs = new Float32Array(width * height * 3);
  for (let p = 0; p < width * height; p++) {
    for (let c = 0; c < 3; c++) {
      diffs[p * 3 + c] = data[p * 4 + c] - blurred[p * 4 + c];
    }
  }
  if (noise > 0) {
    const smooth = Float32Array.from(diffs);
    boxBlur(smooth, width, height, Math.max(0.6, reach * 0.5), 3);
    const mix = noise / 100;
    for (let k = 0; k < diffs.length; k++) {
      diffs[k] += (smooth[k] - diffs[k]) * mix;
    }
  }
  for (let p = 0; p < width * height; p++) {
    const share = (mask ? mask[p] : 1) * (tones ? tones[p] : 1);
    if (share === 0) continue;
    const i = p * 4;
    for (let c = 0; c < 3; c++) {
      const diff = diffs[p * 3 + c];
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
  let outY = y;
  let outCb = cb;
  let outCr = cr;
  const plan = noisePlan(settings, width, height);
  if (plan.color) {
    const { radius, eps, wide, mix, share } = plan.color;
    let [fb, fr] = guidedFilter(y, [cb, cr], width, height, radius, eps);
    if (wide >= 0.3) {
      const sb = fb.slice();
      const sr = fr.slice();
      boxBlur(sb, width, height, wide, 1);
      boxBlur(sr, width, height, wide, 1);
      fb = fb.map((v, p) => v + (sb[p] - v) * mix);
      fr = fr.map((v, p) => v + (sr[p] - v) * mix);
    }
    outCb = cb.map((v, p) => v + (fb[p] - v) * share);
    outCr = cr.map((v, p) => v + (fr[p] - v) * share);
  }
  if (plan.luminance) {
    const { radius, eps, back, share } = plan.luminance;
    const [smooth] = guidedFilter(y, [y], width, height, radius, eps);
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
    // Uint8ClampedArray rounds to the nearest level by itself.
    data[i] = r * 255;
    data[i + 1] = g * 255;
    data[i + 2] = b * 255;
  }
}

/**
 * Noise reduction's filters on a picture this big, as the settings ask:
 * the color planes' guided filter (box radius, eps), how far larger
 * blotches are evened out (a blur's sigma, below 0.3 none) and by how
 * much, and how much of it is kept; the brightness's guided filter, how
 * much local contrast comes back and how much is kept. Null where its
 * amount is 0.
 */
export function noisePlan(
  settings: NoiseSettings,
  width: number,
  height: number,
) {
  const short = Math.min(width, height);
  const { color, luminance } = settings;
  const strength = luminance / 100;
  return {
    // Color noise: the two color planes smoothed along the brightness's
    // edges; less detail lets color cross softer edges, smoothness evens
    // out larger blotches too.
    color:
      color > 0
        ? {
            radius: Math.max(
              1,
              Math.round(short * (0.002 + (color / 100) * 0.01)),
            ),
            eps: 1e-4 + (1 - settings.colorDetail / 100) ** 2 * 0.02,
            wide:
              (settings.colorSmoothness / 100) * short * 0.01 * (color / 100),
            mix: settings.colorSmoothness / 200,
            share: Math.min(1, color / 50),
          }
        : null,
    // Luminance noise: brightness smoothed where it is flat; more detail
    // keeps finer changes as edges.
    luminance:
      luminance > 0
        ? {
            radius: Math.max(
              1,
              Math.round(short * (0.002 + (luminance / 100) * 0.01)),
            ),
            eps:
              (0.001 + (1 - settings.luminanceDetail / 100) * 0.03) *
              strength *
              strength,
            back: (settings.luminanceContrast / 100) * 0.6,
            share: Math.min(1, strength * 2),
          }
        : null,
  };
}

/*
 * Photoshop's Reduce Noise › Remove JPEG Artifact: the steps a JPEG's 8 × 8
 * blocks leave in smooth parts, evened out. Where the grid lies is read off
 * the picture (a crop moves it), and only small steps on it are spread over
 * the four pixels round them; a real edge, or texture beside the line,
 * stays as it is.
 */

/** A JPEG's blocks are this many pixels across. */
export const BLOCK = 8;
/** A step on the grid this big (0–255) is an edge of the picture, not of a block. */
export const EDGE_STEP = 28;
/** Pixels either side changing this much are texture, not a flat block. */
export const TEXTURE_STEP = 10;

const lumaAt = (data: Uint8ClampedArray, i: number) =>
  0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];

/**
 * Where the block grid lies along one axis (0–7: the first pixel of a
 * block), or null when the picture shows none: the offset whose lines step
 * clearly more, on average, than the pixels between them.
 */
export function blockGridOffset(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  across: boolean,
): number | null {
  const along = across ? width : height;
  const lines = across ? height : width;
  if (along < BLOCK * 2) return null;
  const sums = new Float64Array(BLOCK);
  for (let line = 0; line < lines; line++) {
    for (let at = 1; at < along; at++) {
      const i = across ? (line * width + at) * 4 : (at * width + line) * 4;
      const before = across ? i - 4 : i - width * 4;
      sums[at % BLOCK] += Math.abs(lumaAt(data, i) - lumaAt(data, before));
    }
  }
  return gridOffsetOf(sums, along, lines);
}

/**
 * Where the block grid lies from the steps' sums (0–255 brightness, from
 * each pixel to the one before it along the axis, summed by position mod
 * 8), `along` pixels a line and `lines` lines; null when there is none.
 */
export function gridOffsetOf(
  sums: ArrayLike<number>,
  along: number,
  lines: number,
): number | null {
  if (along < BLOCK * 2) return null;
  // Steps at each position mod 8: from 1 to along − 1.
  const counts = Array.from(
    { length: BLOCK },
    (_, k) => lines * (Math.floor((along - 1 - k) / BLOCK) + (k ? 1 : 0)),
  );
  const means = Array.from(
    { length: BLOCK },
    (_, k) => sums[k] / Math.max(1, counts[k]),
  );
  let best = 0;
  for (let k = 1; k < BLOCK; k++) if (means[k] > means[best]) best = k;
  const others =
    means.reduce((sum, mean, k) => (k === best ? sum : sum + mean), 0) /
    (BLOCK - 1);
  // Clearly more than between them, and a step one can see at all.
  return means[best] > 0.4 && means[best] > others * 1.3 + 0.1 ? best : null;
}

/** Evens out the block steps along one axis, in place. */
function deblockAxis(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  across: boolean,
  offset: number,
) {
  const along = across ? width : height;
  const lines = across ? height : width;
  const step = across ? 4 : width * 4;
  for (let line = 0; line < lines; line++) {
    for (let at = offset || BLOCK; at < along - 1; at += BLOCK) {
      if (at < 2) continue;
      const q0 = across ? (line * width + at) * 4 : (at * width + line) * 4;
      const p0 = q0 - step;
      const p1 = p0 - step;
      const q1 = q0 + step;
      const lp0 = lumaAt(data, p0);
      const lq0 = lumaAt(data, q0);
      if (Math.abs(lq0 - lp0) >= EDGE_STEP) continue;
      if (
        Math.abs(lumaAt(data, p1) - lp0) > TEXTURE_STEP ||
        Math.abs(lumaAt(data, q1) - lq0) > TEXTURE_STEP
      ) {
        continue;
      }
      for (let c = 0; c < 3; c++) {
        const d = data[q0 + c] - data[p0 + c];
        // A ramp over p1 p0 | q0 q1: an eighth, three, five, seven eighths.
        data[p1 + c] += d / 8;
        data[p0 + c] += (3 * d) / 8;
        data[q0 + c] -= (3 * d) / 8;
        data[q1 + c] -= d / 8;
      }
    }
  }
}

/**
 * Remove JPEG Artifact: the 8 × 8 block steps in RGBA `data` evened out in
 * place, across and then down, each where its grid is found; alpha kept.
 */
export function removeJpegArtifacts(
  data: Uint8ClampedArray,
  width: number,
  height: number,
) {
  const across = blockGridOffset(data, width, height, true);
  if (across !== null) deblockAxis(data, width, height, true, across);
  const down = blockGridOffset(data, width, height, false);
  if (down !== null) deblockAxis(data, width, height, false, down);
}
