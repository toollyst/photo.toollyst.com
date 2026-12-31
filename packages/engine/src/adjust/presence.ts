/*
 * Lightroom's Presence: texture (the middle-sized detail, like skin pores
 * and bark, more or less of it), clarity (local contrast in the midtones,
 * without halos at edges) and dehaze (the haze of distance taken out, or
 * put in). All sizes are shares of the picture's short side, so a preview
 * and the full photo come out alike. Pure, on RGBA bytes in place (or
 * floats in the same 0–255 units, to work it out exactly).
 */

import { boxBlur } from '../core/pixels/box-blur';
import type { Size } from '../core/types';
import { guidedFilter } from '../retouch/guided-filter';

/** −100–100 each. */
export type Presence = { texture: number; clarity: number; dehaze: number };

/** How far clarity reaches, a share of the short side. */
const CLARITY_REACH = 0.02;
/** Texture's band: detail between these two blurs, shares of the short side. */
const TEXTURE_FINE = 0.0012;
const TEXTURE_COARSE = 0.006;
/** The side dehaze measures haze on, and its patch, a share of the short side. */
const HAZE_SIDE = 512;
const HAZE_PATCH = 0.012;
/** The least light dehaze lets through, so the haziest parts don't blow up. */
export const MIN_TRANSMISSION = 0.1;
/** The guided filter's eps for clarity's large shapes. */
export const CLARITY_EPS = 0.01;

/**
 * Texture and clarity's sizes on a picture this big: clarity's box (the
 * guided filter's radius) and texture's two blurs (sigmas), in pixels.
 */
export function presenceSizes(width: number, height: number) {
  const short = Math.min(width, height);
  return {
    clarity: Math.max(2, Math.round(short * CLARITY_REACH)),
    fine: Math.max(0.5, short * TEXTURE_FINE),
    coarse: Math.max(1.5, short * TEXTURE_COARSE),
  };
}

const luma = (r: number, g: number, b: number) =>
  (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;

/** The picture's brightness as floats, 0–1. */
function lumaPlane(
  data: Uint8ClampedArray | Float32Array,
  count: number,
): Float32Array {
  const plane = new Float32Array(count);
  for (let p = 0; p < count; p++) {
    const i = p * 4;
    plane[p] = luma(data[i], data[i + 1], data[i + 2]);
  }
  return plane;
}

/**
 * How much of clarity a brightness `l` takes: all in the middle, none at
 * black or white, nor past them (where `1 − (2l − 1)²` turns negative and
 * would reverse clarity, many times over).
 */
export const midtoneShare = (l: number) => Math.max(0, 1 - (2 * l - 1) ** 2);

/** Texture and clarity: a new brightness for each pixel. */
function detail(
  plane: Float32Array,
  width: number,
  height: number,
  { texture, clarity }: Presence,
  of: Size,
): Float32Array {
  const sizes = presenceSizes(of.width, of.height);
  const out = Float32Array.from(plane);
  if (clarity) {
    // The large shapes, kept sharp at their edges: what is left is local
    // contrast, and boosting it leaves no halo round a skyline.
    const [base] = guidedFilter(
      plane,
      [plane],
      width,
      height,
      sizes.clarity,
      CLARITY_EPS,
    );
    const k = clarity / 100;
    for (let p = 0; p < out.length; p++) {
      const l = plane[p];
      out[p] += k * (l - base[p]) * midtoneShare(l);
    }
  }
  if (texture) {
    const fine = Float32Array.from(plane);
    const coarse = Float32Array.from(plane);
    boxBlur(fine, width, height, sizes.fine, 1);
    boxBlur(coarse, width, height, sizes.coarse, 1);
    const k = texture / 100;
    for (let p = 0; p < out.length; p++) out[p] += k * (fine[p] - coarse[p]);
  }
  return out;
}

/** A copy of the picture `scale` times its size, nearest pixels: floats 0–1. */
function shrunk(
  data: Uint8ClampedArray | Float32Array,
  width: number,
  height: number,
  scale: number,
) {
  const w = Math.max(1, Math.round(width * scale));
  const h = Math.max(1, Math.round(height * scale));
  const rgb = new Float32Array(w * h * 3);
  for (let y = 0; y < h; y++) {
    const sy = Math.min(height - 1, Math.floor(y / scale));
    for (let x = 0; x < w; x++) {
      const sx = Math.min(width - 1, Math.floor(x / scale));
      const i = (sy * width + sx) * 4;
      const o = (y * w + x) * 3;
      rgb[o] = data[i] / 255;
      rgb[o + 1] = data[i + 1] / 255;
      rgb[o + 2] = data[i + 2] / 255;
    }
  }
  return { rgb, w, h };
}

/** Each value the least in the square `radius` round it. */
function minFilter(
  plane: Float32Array,
  width: number,
  height: number,
  radius: number,
): Float32Array {
  const across = new Float32Array(plane.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let least = 1;
      const from = Math.max(0, x - radius);
      const to = Math.min(width - 1, x + radius);
      for (let s = from; s <= to; s++) {
        const v = plane[y * width + s];
        if (v < least) least = v;
      }
      across[y * width + x] = least;
    }
  }
  const out = new Float32Array(plane.length);
  for (let x = 0; x < width; x++) {
    for (let y = 0; y < height; y++) {
      let least = 1;
      const from = Math.max(0, y - radius);
      const to = Math.min(height - 1, y + radius);
      for (let s = from; s <= to; s++) {
        const v = across[s * width + x];
        if (v < least) least = v;
      }
      out[y * width + x] = least;
    }
  }
  return out;
}

/**
 * The haze: the color of the air (the brightest of the haziest pixels)
 * and how much of each pixel is haze, 0–1 (its dark channel against the
 * air: the light that comes through is 1 − haze), by the dark channel
 * prior (He, Sun and Tang), measured on a small copy and refined to the
 * picture's edges with the guided filter.
 */
export function hazeOf(
  data: Uint8ClampedArray | Float32Array,
  width: number,
  height: number,
  guide: Float32Array,
): { air: [number, number, number]; haze: Float32Array } {
  const scale = hazeScale(width, height);
  const { rgb, w, h } = shrunk(data, width, height, scale);
  const { air, haze } = smallHaze(rgb, w, h);
  // Back to full size (bilinear), then onto the picture's edges.
  const full = new Float32Array(width * height);
  for (let y = 0; y < height; y++) {
    const fy = Math.min(h - 1, Math.max(0, (y + 0.5) * scale - 0.5));
    const y0 = Math.floor(fy);
    const y1 = Math.min(h - 1, y0 + 1);
    const ty = fy - y0;
    for (let x = 0; x < width; x++) {
      const fx = Math.min(w - 1, Math.max(0, (x + 0.5) * scale - 0.5));
      const x0 = Math.floor(fx);
      const x1 = Math.min(w - 1, x0 + 1);
      const tx = fx - x0;
      const top = haze[y0 * w + x0] * (1 - tx) + haze[y0 * w + x1] * tx;
      const bottom = haze[y1 * w + x0] * (1 - tx) + haze[y1 * w + x1] * tx;
      full[y * width + x] = top * (1 - ty) + bottom * ty;
    }
  }
  const [refined] = guidedFilter(
    guide,
    [full],
    width,
    height,
    hazeRadius(width, height),
    HAZE_EPS,
  );
  return { air, haze: refined };
}

/** The share of the picture's size dehaze measures haze on. */
export const hazeScale = (width: number, height: number) =>
  Math.min(1, HAZE_SIDE / Math.max(width, height));

/** The guided filter's box that lays the haze onto the picture's edges, and its eps. */
export const hazeRadius = (width: number, height: number) =>
  Math.max(2, Math.round(Math.min(width, height) * HAZE_PATCH * 2));
export const HAZE_EPS = 0.001;

/**
 * The air's color and the haze of each pixel of a small copy (`rgb`, 0–1
 * floats, 3 a pixel, `w` × `h`): what `hazeOf` measures before laying it
 * onto the full picture.
 */
export function smallHaze(
  rgb: Float32Array,
  w: number,
  h: number,
): { air: [number, number, number]; haze: Float32Array } {
  const count = w * h;
  const dark = new Float32Array(count);
  for (let p = 0; p < count; p++) {
    dark[p] = Math.min(rgb[p * 3], rgb[p * 3 + 1], rgb[p * 3 + 2]);
  }
  const patch = Math.max(1, Math.round(Math.min(w, h) * HAZE_PATCH));
  const darkest = minFilter(dark, w, h, patch);
  // The air: the brightest pixel among the 0.1% haziest.
  const order = Array.from(darkest.keys()).sort(
    (a, b) => darkest[b] - darkest[a],
  );
  const top = order.slice(0, Math.max(1, Math.round(count * 0.001)));
  let air: [number, number, number] = [0, 0, 0];
  let brightest = -1;
  for (const p of top) {
    const sum = rgb[p * 3] + rgb[p * 3 + 1] + rgb[p * 3 + 2];
    if (sum > brightest) {
      brightest = sum;
      air = [rgb[p * 3], rgb[p * 3 + 1], rgb[p * 3 + 2]];
    }
  }
  const norm = new Float32Array(count);
  for (let p = 0; p < count; p++) {
    norm[p] = Math.min(
      rgb[p * 3] / Math.max(air[0], 1e-3),
      rgb[p * 3 + 1] / Math.max(air[1], 1e-3),
      rgb[p * 3 + 2] / Math.max(air[2], 1e-3),
    );
  }
  return { air, haze: minFilter(norm, w, h, patch) };
}

/** Whether nothing changes. */
export const isNeutralPresence = (presence: Presence) =>
  !presence.texture && !presence.clarity && !presence.dehaze;

/**
 * Texture, clarity and dehaze on `data`, in place. `of`: the whole
 * picture's size when `data` is a part of it, for texture and clarity;
 * dehaze measures the whole of what it is given.
 */
export function applyPresence(
  data: Uint8ClampedArray | Float32Array,
  width: number,
  height: number,
  presence: Presence,
  of: Size = { width, height },
): void {
  if (isNeutralPresence(presence)) return;
  const count = width * height;
  const plane = lumaPlane(data, count);
  if (presence.dehaze) {
    const { air, haze: hazes } = hazeOf(data, width, height, plane);
    const k = presence.dehaze / 100;
    for (let p = 0; p < count; p++) {
      const haze = Math.max(0, Math.min(1, hazes[p]));
      const i = p * 4;
      if (k > 0) {
        const t = Math.max(MIN_TRANSMISSION, 1 - 0.95 * k * haze);
        for (let c = 0; c < 3; c++) {
          const v = data[i + c] / 255;
          data[i + c] = ((v - air[c]) / t + air[c]) * 255;
        }
      } else {
        // More haze: toward the air, most where there is haze already.
        const toward = -k * (0.3 + 0.7 * haze) * 0.8;
        for (let c = 0; c < 3; c++) {
          const v = data[i + c] / 255;
          data[i + c] = (v + (air[c] - v) * toward) * 255;
        }
      }
    }
  }
  if (presence.texture || presence.clarity) {
    const before = presence.dehaze ? lumaPlane(data, count) : plane;
    const after = detail(before, width, height, presence, of);
    for (let p = 0; p < count; p++) {
      const shift = (after[p] - before[p]) * 255;
      if (!shift) continue;
      const i = p * 4;
      data[i] += shift;
      data[i + 1] += shift;
      data[i + 2] += shift;
    }
  }
}
