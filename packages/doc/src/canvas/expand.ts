import { type Area, anchorShare, type Size } from '@photo/engine';
import type { PhotoDocument } from '../document';
import { chained, type Edit } from '../edit';
import { contentAwareFill, FILL_FEATHER } from '../retouch/retouch';
import { type CanvasSize, canvasSize, resizeCanvas } from './artboards';

/*
 * Photoshop's content-aware Crop and Canvas Size outward (and, with the
 * model, Generative Expand): the canvas grows around the picture and the
 * new space is filled from it. Two layers that stay editable: the canvas
 * size (its new space clear) and, just above the photo, a content-aware
 * fill whose mask is the new space. Pure.
 */

/** How the new space is filled: from the picture's own texture, or by the erase model. */
export type ExpandFill = 'texture' | 'model';

/**
 * How far (% of the short side) the fill reaches into the picture on the
 * sides that grew: past the reach of its soft edge, so the new space is
 * filled all the way and the fill fades into the picture.
 */
const OVERLAP = 2 * FILL_FEATHER;

/**
 * The new space when the canvas grows from `from` to `to` around the
 * picture at `anchor`, as a selection: everything but the picture, which is
 * pulled in on the sides that grew so a fill there fades into it. Null when
 * nothing grew.
 */
export function newSpace(from: Size, to: Size, anchor: string): Area | null {
  const share = anchorShare(anchor);
  const at = {
    x: Math.round((to.width - from.width) * share.x),
    y: Math.round((to.height - from.height) * share.y),
  };
  const reach = (Math.min(to.width, to.height) * OVERLAP) / 100;
  /** The picture's span on one axis, pulled in on the sides that grew. */
  const span = (start: number, length: number, size: number) => {
    const end = start + length;
    return [
      Math.max(0, start) + (start > 0 ? reach : 0),
      Math.min(size, end) - (end < size ? reach : 0),
    ];
  };
  const [left, right] = span(at.x, from.width, to.width);
  const [top, bottom] = span(at.y, from.height, to.height);
  const grew =
    at.x > 0 ||
    at.y > 0 ||
    at.x + from.width < to.width ||
    at.y + from.height < to.height;
  if (!grew || right <= left || bottom <= top) return null;
  return {
    parts: [
      {
        op: 'add',
        shape: {
          kind: 'rect',
          rect: {
            x: left / to.width,
            y: top / to.height,
            width: (right - left) / to.width,
            height: (bottom - top) / to.height,
          },
        },
      },
    ],
    feather: FILL_FEATHER,
    invert: true,
  };
}

/**
 * The canvas made `width` × `height` around the picture at `anchor`, the
 * new space filled (see above). Only the canvas changes when nothing grew.
 * Null when the canvas is that size already.
 */
export function expandCanvas(
  photo: PhotoDocument,
  frame: Size,
  {
    width,
    height,
    anchor = 'center',
    fill = 'texture',
  }: { width: number; height: number; anchor?: string; fill?: ExpandFill },
  others: string[],
): Edit<CanvasSize> | null {
  const resized = resizeCanvas(photo, frame, {
    width,
    height,
    anchor,
    color: 'transparent',
  });
  if (!resized) return null;
  const space = newSpace(canvasSize(photo, frame), resized.result, anchor);
  const rect = space?.parts[0].shape;
  const made = chained(photo, [
    () => resized,
    (now) =>
      rect?.kind === 'rect'
        ? contentAwareFill(
            // Just above the photo, filling from it alone.
            { ...now, selection: { kind: 'source' } },
            {
              kind: 'rect',
              rect: rect.rect,
              feather: FILL_FEATHER,
              invert: true,
            },
            others,
            { fill },
          )
        : null,
  ]);
  // The canvas's size, saying what was asked when it is less.
  return made && { ...made, result: resized.result };
}
