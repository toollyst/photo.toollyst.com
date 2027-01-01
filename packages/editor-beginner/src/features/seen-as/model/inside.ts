import { artboardsOf, type PhotoDocument } from '@photo/doc';
import { layerFrame, msg, type Photo } from '@photo/editor';
import type { Rect } from '@photo/engine';

/** Why there is nothing to hide. */
export const NOT_CUT = msg(
  'There are no artboards and no bleed: nothing is cut off.',
);

/** What is left once it is cut, in the canvas's pixels: each page, or the canvas, without its bleed. Null: nothing is cut off. */
export function insideOf(photo: Photo): Rect[] | null {
  const bleed = photo.layout?.bleed ?? 0;
  const boards = artboardsOf(photo as PhotoDocument)?.boards;
  if (!boards && !bleed) return null;
  const { width, height } = layerFrame(photo);
  return (boards ?? [{ x: 0, y: 0, width, height }]).map((page) => ({
    x: page.x + bleed,
    y: page.y + bleed,
    width: Math.max(0, page.width - 2 * bleed),
    height: Math.max(0, page.height - 2 * bleed),
  }));
}
