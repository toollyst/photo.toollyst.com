import type { PhotoDocument } from '@photo/doc';
import { sameData } from '@photo/engine';

import {
  changedIn,
  closerAt,
  laidWhere,
  liftedOff,
  mendedOf,
  softFills,
  withLanded,
} from './mending';
import type { PhotoPixels, PixelPart } from './provider';
import {
  blankCanvas,
  NO_QUALITY,
  type Quality,
  qualityOf,
  withFlattened,
} from './quality';

/** Longer side halos and texture are judged at: a fringe of a few pixels shows. */
const QUALITY_SIDE = 1024;

/**
 * How the photo's edges and texture came through: against the photo before
 * its layers. What was erased or moved is another picture there, and meant
 * to be: a filled place is held against the photo round it, up close, and
 * a thing against how it was where it came from.
 */
export async function qualityNow(
  document: PhotoDocument,
  before: PhotoDocument,
  look: (
    document: PhotoDocument,
    longestSide: number,
    parts?: PixelPart[],
  ) => Promise<PhotoPixels>,
): Promise<Quality> {
  const [after, was] = await Promise.all(
    [document, before].map((each) => look(each, QUALITY_SIDE)),
  );
  // A design on a blank canvas has no photo to keep.
  if (blankCanvas(was)) return NO_QUALITY;
  const mended = mendedOf(document);
  if (!mended) return qualityOf(after, was);
  const drawn = async (each: PhotoDocument) =>
    sameData(each, document)
      ? after
      : sameData(each, before)
        ? was
        : look(each, QUALITY_SIDE);
  const [whole, bare] = await Promise.all(
    [mended.with, mended.without].map(drawn),
  );
  const changed = changedIn(whole, bare);
  const filled = new Uint8Array(changed);
  let lifted = liftedOff(bare);
  for (const { document: alone, way } of mended.landed) {
    const landed = changedIn(await drawn(alone), bare);
    lifted = withLanded(lifted, landed, way);
    for (let p = 0; p < landed.length; p++) if (landed[p]) filled[p] = 0;
  }
  const quality = qualityOf(after, laidWhere(was, whole, changed), lifted);
  const closer = closerAt(filled, changed, after);
  if (!closer) return quality;
  const { width, height } = after.frame;
  const { parts = [] } = await look(
    document,
    1,
    closer.areas.map((area) => ({
      area,
      longestSide: Math.ceil(
        Math.max(area.width * width, area.height * height) + 1,
      ),
    })),
  );
  return withFlattened(quality, softFills(closer, parts, after));
}
