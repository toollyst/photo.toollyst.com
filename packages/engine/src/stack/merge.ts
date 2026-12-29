import { fuse } from './fusion';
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
function fused(mode: 'hdr' | 'focus', images: Layer[], covered?: Uint8Array[]) {
  const { width, height } = images[0];
  const data = fuse({
    mode,
    width,
    height,
    count: images.length,
    shot: (k) => ({
      data: images[k].data,
      channels: 3,
      white: 1,
      covered: covered?.[k],
    }),
  });
  return { width, height, channels: 3, data } satisfies Layer;
}

/**
 * Exposure fusion: each pixel's weight is how much detail it shows
 * (contrast), how colorful (saturation) and how well exposed (near middle
 * gray), so each part comes from the exposures that show it best.
 */
export const exposureFusion = (images: Layer[], covered?: Uint8Array[]) =>
  fused('hdr', images, covered);

/**
 * Focus stacking: each part from the picture where it is sharpest. The
 * sharpness (local contrast, smoothed over a few pixels) is raised to a
 * high power, so the sharpest wins nearly alone, and blended in pyramids.
 */
export const focusStack = (images: Layer[], covered?: Uint8Array[]) =>
  fused('focus', images, covered);

/** The per-pixel stack modes, where each picture covers. */
export function stackPixels(
  images: Layer[],
  mode: StackMode,
  covered?: Uint8Array[],
): Layer {
  const { width, height } = images[0];
  const data = new Float32Array(width * height * 3);
  const values: number[] = [];
  for (let p = 0; p < width * height; p++) {
    for (let c = 0; c < 3; c++) {
      values.length = 0;
      images.forEach((image, k) => {
        if (!covered || covered[k][p]) values.push(image.data[p * 3 + c]);
      });
      let v: number;
      if (mode === 'mean')
        v = values.reduce((a, b) => a + b, 0) / values.length;
      else if (mode === 'lighten') v = Math.max(...values);
      else if (mode === 'darken') v = Math.min(...values);
      else {
        values.sort((a, b) => a - b);
        const mid = values.length >> 1;
        v =
          values.length % 2 ? values[mid] : (values[mid - 1] + values[mid]) / 2;
      }
      data[p * 3 + c] = v;
    }
  }
  return { width, height, channels: 3, data };
}
