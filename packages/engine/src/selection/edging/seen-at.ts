import type { AreaEdge } from '../../core/area/area';
import type { Size } from '../../core/types';
import type { PixelBox } from '../../retouch/pixels';
import type { EdgeView } from '../edge';
import type { EdgeSettings } from './edged';
import { featherReach } from './feather';
import { moveReach } from './move';
import { radiusReach } from './radius';

/*
 * What of a picture is looked at for a view of an edge under a hand
 * (`seen.ts`), and how large: for the window, which has the picture handed
 * over, and for the worker that works on it.
 */

/** The picture made this size, and a box of it, in those pixels. */
export type SeenAt = { of: Size; box: PixelBox };

/** What the edge is given, in pixels of the picture; `strokes`: those since what is painted (`paints`). */
export type EdgeLook = EdgeSettings & { feather: number; invert: boolean };

/** A share (%) of a picture's shorter side in pixels, to a thousandth: a crop leaves a share a hair off. */
const pixelsOf = ({ width, height }: Size, share: number) =>
  Math.round(Math.min(width, height) * share * 10) / 1000;

/** How wide a selection's soft edge is on a picture, in pixels. */
export const featherInPixels = (feather: number, size: Size) =>
  pixelsOf(size, feather);

/** An edge's lengths in pixels of a picture. */
export function edgeInPixels(
  edge: Omit<AreaEdge, 'kind'>,
  size: Size,
): EdgeSettings {
  const pixels = (share: number) => pixelsOf(size, share);
  return {
    specks: pixels(edge.specks),
    even: pixels(edge.even),
    radius: pixels(edge.radius),
    contrast: edge.contrast,
    whole: edge.whole,
    move: pixels(edge.move),
    strokes: edge.strokes ?? [],
  };
}

/** Boxes begin and end on whole squares of this. */
const ROOM = 64;
/** Room round a box, of a few sizes only: a value dragged a little farther asks for no more. */
function roomFor(by: number): number {
  let room = ROOM / 2;
  while (room < by) room = Math.ceil(room * 1.6);
  return room;
}
/** So soft (in the pixels worked in), half as many tell as much. */
const SOFT = 64;
/** No smaller than this share of what shows. */
const LEAST = 1 / 32;

/** What of a picture a view shows, and the size it is worked out at: as it shows, or smaller where its edge is that soft. */
export function seenAt(
  { width, height }: Size,
  view: EdgeView,
  feather: number,
): SeenAt {
  const shown = Math.min(1, Math.max(view.scaleX, view.scaleY));
  let by = shown;
  while (feather * by >= 2 * SOFT && by > shown * LEAST) by /= 2;
  const of = {
    width: Math.max(1, Math.round(width * by)),
    height: Math.max(1, Math.round(height * by)),
  };
  const along = (start: number, count: number, scale: number, all: number) => {
    const from = (0 - start) / (scale * all);
    const to = (count - start) / (scale * all);
    return [from, to] as const;
  };
  const [x0, x1] = along(view.left, view.width, view.scaleX, width);
  const [y0, y1] = along(view.top, view.height, view.scaleY, height);
  const x = Math.max(0, Math.floor(x0 * of.width) - 2);
  const y = Math.max(0, Math.floor(y0 * of.height) - 2);
  return {
    of,
    box: {
      x,
      y,
      width: Math.max(1, Math.min(of.width, Math.ceil(x1 * of.width) + 2) - x),
      height: Math.max(
        1,
        Math.min(of.height, Math.ceil(y1 * of.height) + 2) - y,
      ),
    },
  };
}

/** What is worked out for a view (`at`), over all of another part of the picture (`part`) that shows with it. */
export function seenOver({ of }: SeenAt, part: SeenAt): SeenAt {
  const [x, y] = [of.width / part.of.width, of.height / part.of.height];
  const left = Math.floor(part.box.x * x);
  const top = Math.floor(part.box.y * y);
  const right = Math.ceil((part.box.x + part.box.width) * x);
  const bottom = Math.ceil((part.box.y + part.box.height) * y);
  return {
    of,
    box: {
      x: left,
      y: top,
      width: Math.min(of.width, right) - left,
      height: Math.min(of.height, bottom) - top,
    },
  };
}

/** A box with `by` pixels round it, out to whole squares, on a picture. */
export function grown({ x, y, width, height }: PixelBox, by: number, of: Size) {
  if (!by) return { x, y, width, height };
  const room = roomFor(by);
  const left = Math.max(0, Math.floor((x - room) / ROOM) * ROOM);
  const top = Math.max(0, Math.floor((y - room) / ROOM) * ROOM);
  const right = Math.ceil((x + width + room) / ROOM) * ROOM;
  const bottom = Math.ceil((y + height + room) / ROOM) * ROOM;
  return {
    x: left,
    y: top,
    width: Math.min(of.width, right) - left,
    height: Math.min(of.height, bottom) - top,
  };
}

export const holds = (a: PixelBox, b: PixelBox) =>
  a.x <= b.x &&
  a.y <= b.y &&
  a.x + a.width >= b.x + b.width &&
  a.y + a.height >= b.y + b.height;

/** The boxes each step is worked out in, from what is wanted (`box`) back. */
export function boxesOf(size: Size, { of, box }: SeenAt, look: EdgeLook) {
  const by = of.width / size.width;
  // Each round the one after it: whichever grows, those after it stay.
  const moved = grown(box, featherReach(look.feather * by), of);
  const laid = grown(moved, moveReach(look.move * by), of);
  const smooth = grown(laid, radiusReach(look.radius * by), of);
  return { by, moved, laid, smooth };
}

/** A part of a picture's own pixels (made `of` some size) an edge is found again in. */
export type SeenPicture = SeenAt & {
  /** Straight RGBA, the box's own rows. */
  data: Uint8Array | Uint8ClampedArray;
};

/** The radius, and how far out or in, a slider goes to: the picture is read once for all of a drag. */
export const FARTHEST = 250;
const FARTHEST_MOVE = 100;
/** Softened up to this the picture at hand does; farther there would be much more of it for what is seldom asked. */
const SOFTENED = 40;

/**
 * The part of the picture that has to be at hand for a look; null when it
 * looks at none of it. `most`: the radius it may be dragged to, so that it
 * is read once.
 */
export function pictureFor(
  size: Size,
  at: SeenAt,
  look: EdgeLook,
  most = FARTHEST,
): SeenAt | null {
  const finds = look.strokes.some(({ brush }) => brush === 'find');
  if (!look.radius && !finds) return null;
  const move = Math.max(Math.abs(look.move), FARTHEST_MOVE);
  const feather = Math.max(look.feather, SOFTENED);
  const { laid } = boxesOf(size, at, { ...look, move, feather });
  const by = at.of.width / size.width;
  const radius = Math.max(look.radius, look.radius ? most : 0) * by;
  return { of: at.of, box: grown(laid, radiusReach(radius) || ROOM, at.of) };
}

/** Whether a part of a picture at hand will do for one needed. */
export const pictureWillDo = (have: SeenAt | null, need: SeenAt | null) =>
  !need ||
  (!!have &&
    have.of.width === need.of.width &&
    have.of.height === need.of.height &&
    holds(have.box, need.box));
