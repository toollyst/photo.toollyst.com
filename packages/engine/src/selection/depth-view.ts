import { depthShare } from '../filters/blur-gallery';
import { layPainted } from '../filters/depth-blur';
import { type DepthMap, NO_DEPTH } from './depth';
import type { DepthFocus, DepthSpan } from './depth-focus';

/** A color's channels, 0–255. */
export type Channels = readonly [red: number, green: number, blue: number];

/** What a depth is shown in: the nearest that shows, the farthest, and what is in focus. */
export type DepthColors<Color> = { near: Color; far: Color; sharp: Color };

/** How much of the photo is covered: its shapes are seen through it. */
const COVER = 0.85;

/**
 * How deep a picture's cells are, to look at (straight RGBA, a pixel a
 * cell): from the color of the nearest that shows to that of the farthest,
 * and the less a cell is blurred the more of the color of what is in focus.
 * `painted` (straight RGBA, a pixel a cell): what was painted sharp or
 * blurry over it. Where nothing of the photo is, nothing.
 */
export function depthView(
  { width, height, data }: DepthMap,
  { focus, range, fade }: DepthFocus,
  { near, far }: DepthSpan,
  colors: DepthColors<Channels>,
  painted?: Uint8ClampedArray | null,
): Uint8ClampedArray<ArrayBuffer> {
  const amount = Float32Array.from(data, (depth) =>
    depthShare(depth, focus, range, fade),
  );
  if (painted) layPainted(amount, painted);
  const out = new Uint8ClampedArray(width * height * 4);
  for (let p = 0, i = 0; p < data.length; p++, i += 4) {
    if (data[p] === NO_DEPTH) continue;
    const at = Math.min(1, Math.max(0, (data[p] - near) / (far - near)));
    for (let c = 0; c < 3; c++) {
      const far = colors.near[c] + (colors.far[c] - colors.near[c]) * at;
      out[i + c] = colors.sharp[c] + (far - colors.sharp[c]) * amount[p];
    }
    out[i + 3] = COVER * 255;
  }
  return out;
}
