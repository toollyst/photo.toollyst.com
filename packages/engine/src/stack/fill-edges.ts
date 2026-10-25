import { inpaint } from '../retouch/patch-match';
import type { StitchPixels } from './panorama';

/*
 * Lightroom's Fill Edges: the clear a stitched panorama leaves round its
 * edge filled from the picture itself (content-aware, the same PatchMatch
 * as Content-aware fill), so nothing is cropped off; Photoshop's
 * content-aware straightening fills its corners the same way. Pure.
 */

/** Alpha below which a pixel is clear, to be filled. */
export const CLEAR = 128;

/**
 * About what the content-aware fill holds a pixel of the picture it fills
 * at: the picture twice more, its smaller levels, the patches' matches
 * and costs, and the votes (`retouch/patch-match.ts`).
 */
export const FILL_BYTES_A_PIXEL = 100;

/**
 * `pixels` with its clear filled from the rest and every pixel opaque; or,
 * given `hole` (1 where to fill), only there and opaque there.
 */
export function fillEdges<T extends StitchPixels>(
  pixels: T,
  given?: Uint8Array,
): T {
  const { data, width, height } = pixels;
  const hole = given ?? new Uint8Array(width * height);
  let holes = 0;
  for (let p = 0; p < hole.length; p++) {
    if (given ? hole[p] : data[p * 4 + 3] < CLEAR) {
      hole[p] = 1;
      holes++;
    }
  }
  if (!holes) return pixels;
  const filled = inpaint(pixels, hole);
  for (let p = 0; p < hole.length; p++) {
    if (!given || hole[p]) filled.data[p * 4 + 3] = 255;
  }
  return filled;
}
