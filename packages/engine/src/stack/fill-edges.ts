import { inpaint } from '../retouch/patch-match';
import type { Pixels } from './panorama';

/*
 * Lightroom's Fill Edges: the clear a stitched panorama leaves round its
 * edge filled from the picture itself (content-aware, the same PatchMatch
 * as Content-aware fill), so nothing is cropped off. Pure.
 */

/** Alpha below which a pixel is clear, to be filled. */
const CLEAR = 128;

/** `pixels` with its clear filled from the rest and every pixel opaque. */
export function fillEdges(pixels: Pixels): Pixels {
  const { data, width, height } = pixels;
  const hole = new Uint8Array(width * height);
  let holes = 0;
  for (let p = 0; p < hole.length; p++) {
    if (data[p * 4 + 3] < CLEAR) {
      hole[p] = 1;
      holes++;
    }
  }
  if (!holes) return pixels;
  const filled = inpaint(pixels, hole);
  for (let p = 3; p < filled.data.length; p += 4) filled.data[p] = 255;
  return filled;
}
