import { boxBlur } from '../core/box-blur';
import {
  collapse,
  gaussianPyramid,
  type Layer,
  laplacianPyramid,
  levelsFor,
} from './pyramid';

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

/** |Laplacian| of a gray picture. */
function contrastOf(
  gray: Float32Array,
  width: number,
  height: number,
): Float32Array {
  const out = new Float32Array(gray.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const at = (dx: number, dy: number) =>
        gray[
          Math.min(height - 1, Math.max(0, y + dy)) * width +
            Math.min(width - 1, Math.max(0, x + dx))
        ];
      out[y * width + x] = Math.abs(
        4 * at(0, 0) - at(1, 0) - at(-1, 0) - at(0, 1) - at(0, -1),
      );
    }
  }
  return out;
}

/**
 * Blends the pictures by their weights (one a pixel each), level by level
 * of their Laplacian pyramids, so the joins are as smooth as each level is
 * fine. Weights are normalized here; `covered` says where a picture has
 * pixels at all (aligned ones have edges). The result stays within 0–1,
 * or within the pictures' own values where they go past it.
 */
export function pyramidBlend(images: Layer[], weights: Float32Array[]): Layer {
  const { width, height } = images[0];
  const count = width * height;
  // Normalize: each pixel's weights add up to one.
  const total = new Float32Array(count);
  for (const w of weights) for (let p = 0; p < count; p++) total[p] += w[p];
  const levels = levelsFor(width, height);
  let result: Layer[] | null = null;
  images.forEach((image, k) => {
    const w = new Float32Array(count);
    for (let p = 0; p < count; p++)
      w[p] = total[p] > 0 ? weights[k][p] / total[p] : 1 / images.length;
    const gw = gaussianPyramid({ width, height, channels: 1, data: w }, levels);
    const li = laplacianPyramid(image, levels);
    if (!result) {
      result = li.map((level) => ({
        ...level,
        data: new Float32Array(level.data.length),
      }));
    }
    li.forEach((level, i) => {
      const out = (result as Layer[])[i].data;
      const wl = gw[i].data;
      for (let p = 0; p < wl.length; p++) {
        for (let c = 0; c < 3; c++)
          out[p * 3 + c] += level.data[p * 3 + c] * wl[p];
      }
    });
  });
  // A pyramid rings a little past what went in: kept within 0–1, or as
  // far past it as the pictures go (light past white stays light).
  let least = 0;
  let most = 1;
  for (const image of images) {
    for (const v of image.data) {
      if (v < least) least = v;
      if (v > most) most = v;
    }
  }
  const merged = collapse(result as unknown as Layer[]);
  for (let i = 0; i < merged.data.length; i++) {
    merged.data[i] = Math.max(least, Math.min(most, merged.data[i]));
  }
  return merged;
}

/**
 * Exposure fusion: each pixel's weight is how much detail it shows
 * (contrast), how colorful (saturation) and how well exposed (near middle
 * gray), so each part comes from the exposures that show it best.
 */
export function exposureFusion(images: Layer[], covered?: Uint8Array[]): Layer {
  const { width, height } = images[0];
  const weights = images.map((image, k) => {
    const gray = grayOf(image);
    const contrast = contrastOf(gray, width, height);
    const w = new Float32Array(width * height);
    for (let p = 0; p < w.length; p++) {
      const r = image.data[p * 3];
      const g = image.data[p * 3 + 1];
      const b = image.data[p * 3 + 2];
      const mean = (r + g + b) / 3;
      const saturation = Math.sqrt(
        ((r - mean) ** 2 + (g - mean) ** 2 + (b - mean) ** 2) / 3,
      );
      const well = (v: number) => Math.exp(-((v - 0.5) ** 2) / (2 * 0.2 * 0.2));
      w[p] =
        covered && !covered[k][p]
          ? 0
          : (contrast[p] + 1e-3) *
              (saturation + 1e-3) *
              well(r) *
              well(g) *
              well(b) +
            1e-12;
    }
    return w;
  });
  return pyramidBlend(images, weights);
}

/**
 * Focus stacking: each part from the picture where it is sharpest. The
 * sharpness (local contrast, smoothed over a few pixels) is raised to a
 * high power, so the sharpest wins nearly alone, and blended in pyramids.
 */
export function focusStack(images: Layer[], covered?: Uint8Array[]): Layer {
  const { width, height } = images[0];
  const radius = Math.max(1, Math.min(width, height) / 300);
  const weights = images.map((image, k) => {
    const sharp = contrastOf(grayOf(image), width, height);
    boxBlur(sharp, width, height, radius, 1);
    const w = new Float32Array(width * height);
    for (let p = 0; p < w.length; p++) {
      w[p] = covered && !covered[k][p] ? 0 : (sharp[p] * 100 + 1e-6) ** 4;
    }
    return w;
  });
  return pyramidBlend(images, weights);
}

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
