import type { Rect, Size } from '@photo/engine';

/*
 * How closely photos are looked at, and where: one view for all of them, so
 * the same place of each is on the screen at the same size. A photo that
 * lies a little off the others is moved by its own `off`. Nothing of what
 * is in the photos is looked for to line them up.
 */

/** Screen pixels for each of the photo's (1: 100 %), and what of it is in the middle, in shares. */
export type Zoom = { scale: number; x: number; y: number };

export type Point = { x: number; y: number };

export type Placed = {
  /** Where the photo's corner is in its place, in CSS px, and how large the whole of it is. */
  left: number;
  top: number;
  width: number;
  height: number;
  /** What of it is seen, in shares. */
  seen: Rect;
  scale: number;
};

/** As close as anyone looks. */
export const CLOSEST = 16;

const clamp = (value: number, least: number, most: number) =>
  Math.min(most, Math.max(least, value));

/** The scale at which a photo is seen whole. */
export const fitScale = (photo: Size, place: Size, ratio: number) =>
  Math.min(
    (place.width * ratio) / photo.width,
    (place.height * ratio) / photo.height,
  );

/** Where a photo is in its place, whole (`zoom` null) or as closely as `zoom` says. `ratio`: the screen's pixels in a CSS one. */
export function placed(
  photo: Size,
  place: Size,
  ratio: number,
  zoom: Zoom | null,
  off: Point = { x: 0, y: 0 },
): Placed {
  const scale = zoom?.scale ?? fitScale(photo, place, ratio);
  const width = (photo.width * scale) / ratio;
  const height = (photo.height * scale) / ratio;
  const along = (middle: number, length: number, room: number) => {
    if (length <= room) return (room - length) / 2;
    return clamp(room / 2 - middle * length, room - length, 0);
  };
  // On whole pixels of the screen, or 100 % would blur.
  const snap = (value: number) => Math.round(value * ratio) / ratio;
  const left = snap(along((zoom?.x ?? 0.5) + off.x, width, place.width));
  const top = snap(along((zoom?.y ?? 0.5) + off.y, height, place.height));
  const from = (at: number, length: number) => clamp(-at / length, 0, 1);
  const to = (at: number, length: number, room: number) =>
    clamp((room - at) / length, 0, 1);
  const x = from(left, width);
  const y = from(top, height);
  return {
    left,
    top,
    width,
    height,
    seen: {
      x,
      y,
      width: to(left, width, place.width) - x,
      height: to(top, height, place.height) - y,
    },
    scale,
  };
}

/** Whether a part of a photo has all of another, to a thousandth. */
export const covers = (outer: Rect, inner: Rect) =>
  inner.x >= outer.x - 1e-3 &&
  inner.y >= outer.y - 1e-3 &&
  inner.x + inner.width <= outer.x + outer.width + 1e-3 &&
  inner.y + inner.height <= outer.y + outer.height + 1e-3;

/** What of a photo is under a point of its place, in shares of it. */
export const shareAt = (at: Point, now: Placed): Point => ({
  x: clamp((at.x - now.left) / now.width, 0, 1),
  y: clamp((at.y - now.top) / now.height, 0, 1),
});

/** The middle kept where the photo still fills its place. */
export function held(
  zoom: Zoom,
  photo: Size,
  place: Size,
  ratio: number,
  off: Point = { x: 0, y: 0 },
): Zoom {
  const along = (middle: number, length: number, room: number, o: number) => {
    if (length <= room) return 0.5;
    const half = room / 2 / length;
    return clamp(middle + o, half, 1 - half) - o;
  };
  const { scale } = zoom;
  return {
    scale,
    x: along(zoom.x, (photo.width * scale) / ratio, place.width, off.x),
    y: along(zoom.y, (photo.height * scale) / ratio, place.height, off.y),
  };
}

/** As closely as `scale`, what is under `at` staying there. */
export function zoomedAt(
  at: Point,
  scale: number,
  now: Placed,
  photo: Size,
  place: Size,
  ratio: number,
  off: Point = { x: 0, y: 0 },
): Zoom {
  const under = shareAt(at, now);
  const width = (photo.width * scale) / ratio;
  const height = (photo.height * scale) / ratio;
  return held(
    {
      scale,
      x: under.x + (place.width / 2 - at.x) / width - off.x,
      y: under.y + (place.height / 2 - at.y) / height - off.y,
    },
    photo,
    place,
    ratio,
    off,
  );
}

/** The scale a step closer or farther; null: seen whole again. */
export function stepped(
  scale: number,
  closer: boolean,
  whole: number,
): number | null {
  // Whole numbers of a hundred on the way: what is asked for most is 100 %.
  const levels = [0.125, 0.25, 0.5, 1, 2, 4, 8, CLOSEST].filter(
    (level) => level > whole * 1.05,
  );
  if (closer) {
    return levels.find((level) => level > scale * 1.01) ?? CLOSEST;
  }
  return levels.findLast((level) => level < scale * 0.99) ?? null;
}
