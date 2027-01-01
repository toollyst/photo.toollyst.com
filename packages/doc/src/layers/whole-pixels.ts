import type { Rect, Size } from '@photo/engine';

import { drawnPlacement, type PictureAspect } from '../canvas/layout';
import type { PhotoDocument } from '../document';
import type { Edit } from '../edit';
import { propsOf } from '../vector/paths';
import { type Thing, thingsOf } from './align';
import { groupMove, moveAll, transformBox } from './transform';

/*
 * Edges on whole pixels (Illustrator's Make Pixel Perfect): a shape or a
 * path between two of them is drawn soft. Pure.
 */

const NEAR = 1e-6;

/** Half a pixel, where a line an odd number of pixels wide has its middle on the edge. */
function edgeOf({ items }: Thing, frame: Size): 0 | 0.5 {
  if (items.length !== 1) return 0;
  const [{ step, box }] = items;
  const props = propsOf(step);
  if (!props || props.stroke === 'transparent') return 0;
  if ((props.strokeAlign ?? 'center') !== 'center') return 0;
  const short = Math.min(box.width * frame.width, box.height * frame.height);
  const wide = Math.round((Number(props.strokeWidth) / 100) * short);
  return wide % 2 ? 0.5 : 0;
}

/** A shape or a path, upright and filling its own box: it may be a little wider. Others only move. */
function isSized(
  { items }: Thing,
  frame: Size,
  pictureAspect?: PictureAspect,
): boolean {
  if (items.length !== 1) return false;
  const [{ step, box }] = items;
  if (!propsOf(step) || box.rotation % 90) return false;
  const drawn = drawnPlacement(step, box, frame, pictureAspect);
  return drawn.width === box.width && drawn.height === box.height;
}

/** Where a side lands: both its ends on whole pixels, or only its start, and no smaller than one. */
function along(at: number, length: number, edge: number, sized: boolean) {
  const from = Math.round(at - edge) + edge;
  if (!sized) return [from, length] as const;
  const to = Math.round(at + length - edge) + edge;
  return [from, Math.max(1, to - from)] as const;
}

/**
 * Puts the edges of things on whole pixels of the canvas: a shape or a path
 * by both its ends, a text, a picture or a layer by where it begins. One
 * turned aslant has no edge along them, and stays. Null when nothing moves.
 */
export function toWholePixels(
  photo: PhotoDocument,
  ids: readonly string[],
  frame: Size,
  pictureAspect?: PictureAspect,
): Edit<string[]> | null {
  const things = thingsOf(photo, ids, { frame, pictureAspect }).filter(
    ({ items }) => items.every(({ box }) => !(box.rotation % 90)),
  );
  const moves = things.flatMap((thing) => {
    const { id, box } = thing;
    const edge = edgeOf(thing, frame);
    const sized = isSized(thing, frame, pictureAspect);
    const [x, width] = along(
      box.x * frame.width,
      box.width * frame.width,
      edge,
      sized && box.width > 0,
    );
    const [y, height] = along(
      box.y * frame.height,
      box.height * frame.height,
      edge,
      sized && box.height > 0,
    );
    const to: Rect = {
      x: x / frame.width,
      y: y / frame.height,
      width: width / frame.width,
      height: height / frame.height,
    };
    const same = (['x', 'y', 'width', 'height'] as const).every(
      (key) => Math.abs(to[key] - box[key]) < NEAR,
    );
    if (same) return [];
    const how = { from: box, to, size: frame };
    return [
      {
        ids: [id],
        box: (each: Parameters<typeof transformBox>[0]) =>
          transformBox(each, how),
        point: groupMove(how),
      },
    ];
  });
  const made = moves.length ? moveAll(photo, moves, frame) : null;
  return (
    made && {
      label: 'Fit to pixels',
      steps: made.steps,
      selection: photo.selection,
      result: made.boxed,
    }
  );
}
