import { boxBlur, boxMean } from '../core/pixels/box-blur';
import { distanceToShape } from '../style/alpha';

/*
 * Photoshop's Edit › Auto-Blend Layers, as layer masks: for layers lined
 * up over each other (bottom first, each drawn alone, RGBA of one size),
 * which one each pixel comes from. "stack" (a focus stack) takes the
 * sharpest there (the most local Laplacian energy); "panorama" the one
 * that pixel is furthest inside. The choices are softened a little so the
 * seams don't show, then written as masks that, each drawn normally over
 * the ones below, mix them so. Pure.
 */

export const AUTO_BLEND_METHODS = ['stack', 'panorama'] as const;
export type AutoBlendMethod = (typeof AUTO_BLEND_METHODS)[number];

export type BlendPicture = {
  width: number;
  height: number;
  data: Uint8ClampedArray;
};

/** Of the shorter side: how far round a pixel sharpness is judged. */
const SHARP_REACH = 0.01;
/** Of the shorter side: how soft the seams between layers are. */
const SEAM = { stack: 0.01, panorama: 0.005 } as const;

/** Each pixel's local sharpness: |Laplacian| of its brightness, averaged round it; −1 where it is clear. */
function sharpness(picture: BlendPicture, reach: number): Float32Array {
  const { width, height, data } = picture;
  const gray = new Float32Array(width * height);
  for (let p = 0; p < gray.length; p++) {
    gray[p] =
      0.299 * data[p * 4] + 0.587 * data[p * 4 + 1] + 0.114 * data[p * 4 + 2];
  }
  const energy = new Float32Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const at = (dx: number, dy: number) =>
        gray[
          Math.min(height - 1, Math.max(0, y + dy)) * width +
            Math.min(width - 1, Math.max(0, x + dx))
        ];
      energy[y * width + x] = Math.abs(
        4 * at(0, 0) - at(1, 0) - at(-1, 0) - at(0, 1) - at(0, -1),
      );
    }
  }
  boxMean(energy, width, height, reach);
  return energy;
}

/** Each pixel's distance inside the layer from its clear edge. */
function depthInside(picture: BlendPicture): Float32Array {
  const { width, height, data } = picture;
  const clear = new Uint8ClampedArray(width * height);
  for (let p = 0; p < clear.length; p++) {
    clear[p] = data[p * 4 + 3] >= 128 ? 0 : 255;
  }
  const out = new Float32Array(width * height);
  if (!clear.some((value) => value)) return out.fill(1e6);
  const distance = distanceToShape({ data: clear, width, height });
  for (let p = 0; p < out.length; p++) out[p] = distance[p];
  return out;
}

/**
 * Masks (one byte a pixel, opaque where the layer shows) for `layers`,
 * bottom first: each drawn normally over the ones below, they show each
 * pixel from the layer `method` picks there.
 */
export function autoBlendMasks(
  layers: readonly BlendPicture[],
  method: AutoBlendMethod,
): Uint8ClampedArray[] {
  const [first] = layers;
  if (!first) return [];
  const { width, height } = first;
  const short = Math.min(width, height);
  const count = width * height;
  const scores = layers.map((layer) =>
    method === 'stack'
      ? sharpness(layer, Math.max(1, Math.round(short * SHARP_REACH)))
      : depthInside(layer),
  );
  const covered = layers.map((layer) => {
    const out = new Float32Array(count);
    for (let p = 0; p < count; p++) out[p] = layer.data[p * 4 + 3] / 255;
    return out;
  });
  // Each pixel to the best layer that covers it (the lower one on a tie).
  const weights = layers.map(() => new Float32Array(count));
  for (let p = 0; p < count; p++) {
    let best = -1;
    let most = -1;
    for (let i = 0; i < layers.length; i++) {
      if (covered[i][p] < 0.5) continue;
      if (scores[i][p] > most) {
        most = scores[i][p];
        best = i;
      }
    }
    if (best >= 0) weights[best][p] = 1;
  }
  const soft = Math.max(1, short * SEAM[method]) / 2;
  for (const weight of weights) boxBlur(weight, width, height, soft, 1);
  // Only where each layer is, then shares of one.
  for (let p = 0; p < count; p++) {
    let sum = 0;
    for (let i = 0; i < layers.length; i++) {
      weights[i][p] *= covered[i][p];
      sum += weights[i][p];
    }
    if (sum > 0) for (const weight of weights) weight[p] /= sum;
  }
  // A layer drawn over the ones below keeps its share of all so far.
  const masks = layers.map(() => new Uint8ClampedArray(count));
  for (let p = 0; p < count; p++) {
    let sofar = 0;
    for (let i = 0; i < layers.length; i++) {
      sofar += weights[i][p];
      masks[i][p] =
        sofar > 1e-6 ? Math.round((weights[i][p] / sofar) * 255) : 0;
    }
  }
  return masks;
}
