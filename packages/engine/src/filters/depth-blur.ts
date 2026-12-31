import type { Homography } from '../core/place/placement';
import { type DepthMap, depthAt } from '../selection/depth';
import { type FineDepth, fineDepthOf } from '../selection/edging/guided-all';
import type { Steps } from '../selection/edging/plane';
import { apertureBlur, type Iris } from './aperture';
import { depthShare } from './blur-gallery';
import { brightened } from './blurs';
import { fromPlanes, type Planes, toPlanes } from './planes';

/*
 * Lens Blur by depth. How blurred each pixel is (0 in focus, 1 all of the
 * strength) goes by its depth; what is in focus never colors what is not:
 * every pixel gives of its light by as much as it is itself out of focus.
 * No mask of a subject is made, nothing hidden is filled in, and light is
 * gathered, never spread. Pure: numbers in, numbers out.
 */

/** What of the depth is in focus: `range` either side of `focus`, all blurred `fade` past that; 0–100. */
export type InFocus = { focus: number; range: number; fade: number };

/** A picture's depth: at its own pixels as its colors say, and the model's map. */
export type DepthRead = { fine: FineDepth; map: DepthMap };

/** Reads the finer depth between its pixels. */
function fineAt({ width, height, data }: FineDepth, x: number, y: number) {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const left = Math.min(width - 1, Math.max(0, x0));
  const top = Math.min(height - 1, Math.max(0, y0)) * width;
  const [tx, ty] = [x - x0, y - y0];
  if (tx < 1e-6 && ty < 1e-6) return fineDepthOf(data[top + left]);
  const right = Math.min(width - 1, Math.max(0, x0 + 1));
  const bottom = Math.min(height - 1, Math.max(0, y0 + 1)) * width;
  return fineDepthOf(
    (data[top + left] * (1 - tx) + data[top + right] * tx) * (1 - ty) +
      (data[bottom + left] * (1 - tx) + data[bottom + right] * tx) * ty,
  );
}

/**
 * How blurred each pixel of a `width` × `height` canvas is: by the finer
 * depth and by the map, the sharper of the two. A thing's own edge is kept
 * by the first, the hair flying off it by the second. `back`: from places
 * (0–1) on the canvas to those on the picture the depth is of; null when
 * it is that picture.
 */
export function depthAmount(
  { fine, map }: DepthRead,
  back: Homography | null,
  width: number,
  height: number,
  { focus, range, fade }: InFocus,
): Float32Array {
  const out = new Float32Array(width * height);
  const [a, b, c, d, e, f, g, h, i] = back ?? [1, 0, 0, 0, 1, 0, 0, 0, 1];
  for (let y = 0, p = 0; y < height; y++) {
    const v = (y + 0.5) / height;
    for (let x = 0; x < width; x++, p++) {
      const u = (x + 0.5) / width;
      const w = g * u + h * v + i;
      const s = (a * u + b * v + c) / w;
      const t = (d * u + e * v + f) / w;
      const own = depthShare(
        // A place a crop or a quarter turn moved whole pixels is that pixel.
        fineAt(fine, near(s * fine.width - 0.5), near(t * fine.height - 0.5)),
        focus,
        range,
        fade,
      );
      if (own === 0) continue;
      const far = depthAt(map, s * map.width - 0.5, t * map.height - 0.5);
      out[p] = Math.min(own, depthShare(far, focus, range, fade));
    }
  }
  return out;
}

/**
 * What was painted over how blurred each pixel is, from pixel `from` on:
 * `paint` (straight RGBA) black where it stays sharp, white where it takes
 * all of the blur, as much as it is there. Over the amount, before anything
 * is blurred by it: what is painted sharp gives none of its color either.
 */
export function layPainted(
  amount: Float32Array,
  paint: Uint8ClampedArray,
  from = 0,
) {
  for (let p = from, i = 0; i < paint.length; p++, i += 4) {
    const cover = paint[i + 3] / 255;
    if (cover) amount[p] += (paint[i] / 255 - amount[p]) * cover;
  }
}

/** A place as good as on a pixel is on it. */
const near = (at: number) => {
  const whole = Math.round(at);
  return Math.abs(at - whole) < 1e-3 ? whole : at;
};

/** Copies blurred to a quarter, half, three quarters and all of the strength. */
const LEVELS = 4;

/** What a pixel in focus gives still, so that far inside there is something to divide by. */
const LEAST = 1e-3;

/** Whether nothing of a picture is see-through. */
function solid(data: Uint8ClampedArray): boolean {
  for (let i = 3; i < data.length; i += 4) if (data[i] < 255) return false;
  return true;
}

export type Lights = {
  /** How much bright spots bloom, 0–100, and how bright they must be, 0–255. */
  highlights: number;
  level: number;
  iris: Iris;
};

/**
 * The picture (RGBA bytes) and its copies through the lens, a quarter to
 * all of `radius`, each pixel giving by `amount`: what `mixByMask` mixes
 * by the same amount. Where that is even they are the plain lens blur's.
 * One copy at a time.
 */
export function* sharpKeptLevels(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  amount: Float32Array,
  radius: number,
  { highlights, level, iris }: Lights,
): Steps<Uint8ClampedArray[]> {
  const levels = [data];
  const isSolid = solid(data);
  // Lights are lit before anything is weighed: weighed first they would be too dark to bloom.
  const lit = brightened(
    toPlanes(data, width, height, true),
    highlights,
    level,
  );
  const light = lit.data;
  const giving: Planes = { width, height, data: light };
  const weights = isSolid ? null : new Float32Array(data.length);
  for (let p = 0, i = 0; p < amount.length; p++, i += 4) {
    const weight = amount[p] + LEAST;
    light[i] *= weight;
    light[i + 1] *= weight;
    light[i + 2] *= weight;
    light[i + 3] *= weight;
    if (weights) weights[i] = weight * 255;
  }
  for (let k = 1; k <= LEVELS; k++) {
    const reach = (radius * k) / LEVELS;
    if (reach < 1) {
      levels.push(data);
      continue;
    }
    const blurred = apertureBlur(giving, reach, iris).data;
    // How much was given to each pixel. Solid, its alpha says.
    const given = weights
      ? apertureBlur({ width, height, data: weights }, reach, iris).data
      : null;
    for (let i = 0; i < blurred.length; i += 4) {
      const by = 255 / (given ? given[i] : blurred[i + 3]);
      blurred[i] *= by;
      blurred[i + 1] *= by;
      blurred[i + 2] *= by;
      blurred[i + 3] *= by;
    }
    const copy = new Uint8ClampedArray(data.length);
    fromPlanes({ width, height, data: blurred }, copy, true);
    levels.push(copy);
    yield;
  }
  return levels;
}
