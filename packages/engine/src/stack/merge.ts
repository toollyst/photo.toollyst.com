import { type FusionShot, fuse } from './fusion';
import type { Layer } from './pyramid';

/*
 * Merging photos of one scene, already lined up (`align.ts`): exposure
 * fusion (Mertens, Kautz and Van Reeth) for a bracket, the way Photoshop's
 * and Lightroom's HDR merges give a natural picture; focus stacking (each
 * part from the photo where it is sharpest, as Auto-Blend Layers stacks);
 * and the per-pixel stack modes (median clears passers-by, mean smooths
 * noise or makes a long exposure, lighten and darken for light trails).
 * Both blends happen in Laplacian pyramids, so there are no seams. Pure,
 * on RGB floats 0–1, three a pixel.
 */

export type StackMode = 'median' | 'mean' | 'lighten' | 'darken';

/** Gray of an RGB float picture. */
export function grayOf(image: Layer): Float32Array {
  const out = new Float32Array(image.width * image.height);
  for (let p = 0; p < out.length; p++) {
    out[p] =
      0.299 * image.data[p * 3] +
      0.587 * image.data[p * 3 + 1] +
      0.114 * image.data[p * 3 + 2];
  }
  return out;
}

/** Pictures all in hand, merged a shot at a time. */
function fused(
  mode: 'hdr' | 'focus',
  images: Layer[],
  covered?: Uint8Array[],
  shares?: FusionShot['share'][],
) {
  const { width, height } = images[0];
  const data = fuse({ mode, width, height, count: images.length }, (k) => ({
    data: images[k].data,
    channels: 3,
    white: 1,
    covered: covered?.[k],
    share: shares?.[k],
  }));
  return { width, height, channels: 3, data } satisfies Layer;
}

/**
 * Exposure fusion: each pixel's weight is how much detail it shows
 * (contrast), how colorful (saturation) and how well exposed (near middle
 * gray), so each part comes from the exposures that show it best.
 */
export const exposureFusion = (
  images: Layer[],
  covered?: Uint8Array[],
  shares?: FusionShot['share'][],
) => fused('hdr', images, covered, shares);

/**
 * Focus stacking: each part from the picture where it is sharpest. The
 * sharpness (local contrast, smoothed over a few pixels) is raised to a
 * high power, so the sharpest wins nearly alone, and blended in pyramids.
 */
export const focusStack = (images: Layer[], covered?: Uint8Array[]) =>
  fused('focus', images, covered);

/** What the values a pixel has in the shots that cover it come to. */
function together(values: number[], count: number, mode: StackMode): number {
  if (mode === 'mean' || mode === 'lighten' || mode === 'darken') {
    let v = values[0];
    for (let k = 1; k < count; k++) {
      if (mode === 'mean') v += values[k];
      else if (mode === 'lighten' ? values[k] > v : values[k] < v)
        v = values[k];
    }
    return mode === 'mean' ? v / count : v;
  }
  // Few values: sorted in place as they stand.
  for (let i = 1; i < count; i++) {
    const v = values[i];
    let at = i;
    while (at > 0 && values[at - 1] > v) {
      values[at] = values[at - 1];
      at--;
    }
    values[at] = v;
  }
  const mid = count >> 1;
  return count % 2 ? values[mid] : (values[mid - 1] + values[mid]) / 2;
}

/** The per-pixel stack modes, where each picture covers. */
export function stackPixels(
  images: Layer[],
  mode: StackMode,
  covered?: Uint8Array[],
): Layer {
  const { width, height } = images[0];
  const data = new Float32Array(width * height * 3);
  const values = new Array<number>(images.length).fill(0);
  for (let p = 0; p < width * height; p++) {
    for (let c = 0; c < 3; c++) {
      let count = 0;
      for (let k = 0; k < images.length; k++) {
        if (!covered || covered[k][p]) {
          values[count++] = images[k].data[p * 3 + c];
        }
      }
      data[p * 3 + c] = together(values, count, mode);
    }
  }
  return { width, height, channels: 3, data };
}

/** The same of rows of RGBA bytes, a pixel there where it is opaque, into `out` (opaque all over). */
export function stackRows(
  shots: Uint8ClampedArray[],
  mode: StackMode,
  out: Uint8ClampedArray,
) {
  const values = new Array<number>(shots.length).fill(0);
  for (let at = 0; at < out.length; at += 4) {
    for (let c = 0; c < 3; c++) {
      let count = 0;
      for (const shot of shots) {
        if (shot[at + 3] === 255) values[count++] = shot[at + c];
      }
      out[at + c] = count ? together(values, count, mode) : 0;
    }
    out[at + 3] = 255;
  }
}
