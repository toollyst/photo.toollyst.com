import type { Painted } from '../../brush/paint';
import { type Area, isAreaKept } from '../../core/area/area';
import type { Size } from '../../core/types';
import { type AreaSources, areaCanvas, liveAreaDraw } from '../mask/area';
import { strokeKeys } from './stroke-cache';
import { keepCanvas, resumedCanvas } from './stroke-canvas';

/*
 * Worker only. Strokes painted while something was selected
 * (`Stroke.within`): none of their paint is past it. The selection is
 * shapes and pixels of its own, the same whatever is on the picture: drawn
 * once for all the strokes that were painted in it.
 */

const BLIND: AreaSources = {
  layer: async () => null,
  under: () =>
    Promise.reject(new Error('A stroke’s selection looks at nothing.')),
  status: () => {},
};

/** How much of a picture's pixels a stroke may be on: 0–255 in a box of it. */
export type Within = (box: {
  x: number;
  y: number;
  width: number;
  height: number;
}) => Uint8ClampedArray;

/** What reads the selections of strokes on a `width` × `height` picture, each drawn once. */
export function strokesWithin(
  picture: ImageBitmap | Size,
): (area: Area) => Promise<Within> {
  const made = new Map<Area, Promise<Within>>();
  const draw = async (area: Area): Promise<Within> => {
    if (!isAreaKept(area)) throw new Error('This selection isn’t its own.');
    const { width, height } = picture;
    const keys = strokeKeys(`within ${width}x${height}`, [area]);
    const start = resumedCanvas<null>(keys, width, height);
    let { canvas } = start;
    if (!start.done) {
      const drawn = liveAreaDraw(area);
      // Only its size is read: nothing of it is looked at.
      if (drawn)
        canvas = await areaCanvas(drawn, picture as ImageBitmap, BLIND);
      await keepCanvas(keys, null, canvas, null);
    }
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas is not available.');
    return ({ x, y, width, height }) => {
      const { data } = context.getImageData(x, y, width, height);
      const out = new Uint8ClampedArray(width * height);
      for (let i = 0; i < out.length; i++) out[i] = data[i * 4 + 3];
      return out;
    };
  };
  return (area) => {
    let on = made.get(area);
    if (!on) {
      on = draw(area);
      made.set(area, on);
    }
    return on;
  };
}

/** Takes the paint past a selection away. */
export function cutToWithin(painted: Painted, within: Within) {
  const covered = within(painted);
  for (let i = 0; i < covered.length; i++) {
    const share = covered[i] / 255;
    if (share === 1) continue;
    for (let c = 0; c < 4; c++) painted.data[i * 4 + c] *= share;
  }
}

/**
 * A box of a paint layer (straight) made ready for a stroke laid only on
 * what is painted there (`Stroke.onPaint`), and how it is given back how
 * much of it is covered: each pixel takes the stroke as one covered whole
 * does. `full`: covered whole.
 */
export function paintedOnly(
  layer: Uint8ClampedArray | Float32Array,
  full: 255 | 1,
): (after: Uint8ClampedArray | Float32Array) => void {
  const covered = new (
    layer instanceof Float32Array ? Float32Array : Uint8ClampedArray
  )(layer.length / 4);
  for (let i = 0; i < covered.length; i++) {
    covered[i] = layer[i * 4 + 3];
    if (covered[i]) layer[i * 4 + 3] = full;
  }
  return (after) => {
    for (let i = 0; i < covered.length; i++) after[i * 4 + 3] = covered[i];
  };
}

/** What a stroke made of a box of its layer (`now`, straight), only as much of it as a selection covers there, in place of what `was` there. */
export function mixWithin(
  now: Uint8ClampedArray | Float32Array,
  was: Uint8ClampedArray | Float32Array,
  covered: Uint8ClampedArray,
) {
  for (let i = 0; i < covered.length; i++) {
    const share = covered[i] / 255;
    if (share === 1) continue;
    const at = i * 4;
    const [a, b] = [now[at + 3] * share, was[at + 3] * (1 - share)];
    const alpha = a + b;
    for (let c = 0; c < 3; c++) {
      now[at + c] = alpha ? (now[at + c] * a + was[at + c] * b) / alpha : 0;
    }
    now[at + 3] = alpha;
  }
}
