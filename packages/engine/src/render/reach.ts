import { pointColorReach } from '../adjust/point-color';
import { hsbOf, LINEAR_OF_BYTE } from '../core/color/color-space';
import { lumaOf } from '../core/color/histogram';
import { bandShares, colorIn } from '../layers/mixer/bands';
import type { ReachView } from './protocol';

/*
 * Worker only. Where one color of the Color Mixer, or a Point Color,
 * reaches, as a picture: what comes into that layer with its color kept as
 * much as the layer changes it, and gray where it doesn't. By the layers'
 * own weights, whatever they are set to.
 */

/** How much a color (0–255) is reached, 0–1. */
function reachOf(view: ReachView): (r: number, g: number, b: number) => number {
  if (view.reach === 'point') {
    const near = pointColorReach({
      color: view.color,
      range: view.range,
      hue: 0,
      saturation: 0,
      lightness: 0,
    });
    return (r, g, b) =>
      near(LINEAR_OF_BYTE[r], LINEAR_OF_BYTE[g], LINEAR_OF_BYTE[b]);
  }
  return (r, g, b) => {
    const clear = colorIn(r, g, b);
    if (!clear) return 0;
    const found = bandShares(hsbOf(r, g, b)[0]).find(
      ({ id }) => id === view.band,
    );
    return found ? found.share * clear : 0;
  };
}

/** Bits of a channel the reach is told apart by: worked out once for each of those colors a photo has. */
const BITS = 6;
const DROPPED = 8 - BITS;

/** What a place with nothing on it is taken for: between a checkerboard's squares. */
const NOTHING = 128;

/** Straight RGBA bytes as that picture, the same size and with nothing of it see-through: it stands over the photo. */
export function reachPicture(
  data: Uint8ClampedArray,
  view: ReachView,
): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(data.length);
  const reach = reachOf(view);
  // 1 more than the reach in 254ths; 0 where it isn't known yet.
  const known = new Uint8Array(1 << (3 * BITS));
  const over = (byte: number, alpha: number) =>
    alpha === 255 ? byte : NOTHING + ((byte - NOTHING) * alpha) / 255;
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const alpha = data[i + 3];
    const color =
      ((r >> DROPPED) << (2 * BITS)) |
      ((g >> DROPPED) << BITS) |
      (b >> DROPPED);
    if (!known[color]) known[color] = 1 + Math.round(reach(r, g, b) * 254);
    const share = (known[color] - 1) / 254;
    const gray = lumaOf(r, g, b);
    out[i] = over(gray + (r - gray) * share, alpha);
    out[i + 1] = over(gray + (g - gray) * share, alpha);
    out[i + 2] = over(gray + (b - gray) * share, alpha);
    out[i + 3] = 255;
  }
  return out;
}
