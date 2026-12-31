import type { Rect, Size } from '@photo/engine';

import type { XY } from './drag-on-stage';

/* Boxes on a photo as a hand draws, sizes and holds them, in its pixels. */

/** Which side or corner of a box: −1 the left or top, 0 its middle, 1 the right or bottom. */
export type Signs = readonly [across: number, down: number];

export const inside = ({ x, y }: XY, box: Rect) =>
  x >= box.x && y >= box.y && x <= box.x + box.width && y <= box.y + box.height;

/** The box from one place to another. */
export const between = (a: XY, b: XY): Rect => ({
  x: Math.min(a.x, b.x),
  y: Math.min(a.y, b.y),
  width: Math.abs(a.x - b.x),
  height: Math.abs(a.y - b.y),
});

/** ⇧ held while drawing: a square. */
export const squared = (from: XY, to: XY): XY => {
  const side = Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y));
  return {
    x: from.x + side * Math.sign(to.x - from.x || 1),
    y: from.y + side * Math.sign(to.y - from.y || 1),
  };
};

/** A box with one side or corner dragged: ⇧ keeps its shape, ⌥ its middle. */
export function resized(
  { x, y, width, height }: Rect,
  [sx, sy]: Signs,
  by: XY,
  keep: boolean,
  centered: boolean,
): Rect {
  const twice = centered ? 2 : 1;
  let w = Math.max(1, width + sx * by.x * twice);
  let h = Math.max(1, height + sy * by.y * twice);
  if (keep) {
    const k =
      sx && sy ? Math.max(w / width, h / height) : sx ? w / width : h / height;
    [w, h] = [width * k, height * k];
  }
  const start = (sign: number, from: number, was: number, now: number) =>
    centered || !sign
      ? from + (was - now) / 2
      : sign > 0
        ? from
        : from + was - now;
  return {
    x: start(sx, x, width, w),
    y: start(sy, y, height, h),
    width: w,
    height: h,
  };
}

/** Its edges on whole pixels, one not pulled where it is. */
export function onPixels(box: Rect): Rect {
  const x = Math.round(box.x);
  const y = Math.round(box.y);
  return {
    x,
    y,
    width: Math.max(1, Math.round(box.x + box.width) - x),
    height: Math.max(1, Math.round(box.y + box.height) - y),
  };
}

/** The box round some. */
export const around = (boxes: readonly Rect[]): Rect => {
  const x = Math.min(...boxes.map((box) => box.x));
  const y = Math.min(...boxes.map((box) => box.y));
  return {
    x,
    y,
    width: Math.max(...boxes.map((box) => box.x + box.width)) - x,
    height: Math.max(...boxes.map((box) => box.y + box.height)) - y,
  };
};

const share = (value: number, of: number) => `${(value / of) * 100}%`;

/** Where a box is on the photo, for what is drawn over it. */
export const boxStyle = (box: Rect, frame: Size) => ({
  left: share(box.x, frame.width),
  top: share(box.y, frame.height),
  width: share(box.width, frame.width),
  height: share(box.height, frame.height),
});
