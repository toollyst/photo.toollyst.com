import { boxMean } from '../core/pixels/box-blur';
import { guidedFilter } from '../retouch/guided-filter';
import {
  type Alpha,
  distanceToShape,
  grow,
  invert,
  shrink,
} from '../style/alpha';
import { smooth as smoothAlpha } from './modify';

/*
 * Photoshop's Select and Mask (Refine Edge). Along the selection's edge, in
 * a band `radius` pixels each side, the edge is found again from the
 * picture: what lies well inside is surely the thing and well outside surely
 * not, and each pixel in the band is as selected as its color sits between
 * the nearby thing's and the nearby ground's (a matte), so hair and fur come
 * out soft and whole. A guided filter then keeps it to the picture's edges;
 * then it is shifted out or in and given contrast. Pure.
 */

export type RefineSettings = {
  /** Pixels each side of the edge the picture decides. */
  radius: number;
  /** 0–100: jagged edges evened out first. */
  smooth: number;
  /** 0–100: a soft edge made firmer. */
  contrast: number;
  /** −100–100: the edge moved in (−) or out (+), a share of the radius. */
  shift: number;
};

/** Means of the colors where `weight` is 1, `reach` pixels round each pixel; weight sum last. */
function localMeans(
  pixels: Uint8ClampedArray,
  weight: Uint8Array,
  width: number,
  height: number,
  reach: number,
): Float32Array {
  const count = width * height;
  const sums = new Float32Array(count * 4);
  for (let p = 0; p < count; p++) {
    if (!weight[p]) continue;
    sums[p * 4] = pixels[p * 4];
    sums[p * 4 + 1] = pixels[p * 4 + 1];
    sums[p * 4 + 2] = pixels[p * 4 + 2];
    sums[p * 4 + 3] = 1;
  }
  boxMean(sums, width, height, reach, 4);
  return sums;
}

export function refineEdge(
  alpha: Alpha,
  pixels: Uint8ClampedArray,
  settings: RefineSettings,
): Alpha {
  const { width, height } = alpha;
  const count = width * height;
  const radius = Math.max(1, settings.radius);
  let mask: Alpha = alpha;
  if (settings.smooth > 0) {
    mask = smoothAlpha(mask, (settings.smooth / 100) * radius);
  }
  const outside = distanceToShape(mask);
  const inside = distanceToShape(invert(mask));
  const sureIn = new Uint8Array(count);
  const sureOut = new Uint8Array(count);
  for (let p = 0; p < count; p++) {
    if (inside[p] > radius) sureIn[p] = 1;
    else if (outside[p] > radius) sureOut[p] = 1;
  }
  const reach = Math.max(2, Math.round(radius * 2));
  const fore = localMeans(pixels, sureIn, width, height, reach);
  const back = localMeans(pixels, sureOut, width, height, reach);
  const matte = new Float32Array(count);
  const guide = new Float32Array(count);
  for (let p = 0; p < count; p++) {
    const i = p * 4;
    guide[p] =
      (0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2]) / 255;
    const was = mask.data[p] / 255;
    matte[p] = was;
    if (sureIn[p] || sureOut[p]) continue;
    const fw = fore[i + 3];
    const bw = back[i + 3];
    if (fw < 1e-3 || bw < 1e-3) continue;
    // Where the color sits on the line from the ground's to the thing's.
    let dot = 0;
    let span = 0;
    for (let c = 0; c < 3; c++) {
      const f = fore[i + c] / fw;
      const b = back[i + c] / bw;
      dot += (pixels[i + c] - b) * (f - b);
      span += (f - b) * (f - b);
    }
    if (span < 100) continue;
    matte[p] = Math.max(0, Math.min(1, dot / span));
  }
  const [kept] = guidedFilter(guide, [matte], width, height, 1, 1e-3);
  const data = new Uint8ClampedArray(count);
  for (let p = 0; p < count; p++) {
    data[p] =
      sureIn[p] || sureOut[p]
        ? mask.data[p]
        : Math.max(0, Math.min(1, kept[p])) * 255;
  }
  let out: Alpha = { ...alpha, data };
  const move = (settings.shift / 100) * radius;
  if (move > 0) out = grow(out, move);
  else if (move < 0) out = shrink(out, -move);
  if (settings.contrast > 0) {
    const k = 1 + (settings.contrast / 100) * 9;
    const firm = new Uint8ClampedArray(count);
    for (let p = 0; p < count; p++) {
      firm[p] = (out.data[p] - 127.5) * k + 127.5;
    }
    out = { ...out, data: firm };
  }
  return out;
}
