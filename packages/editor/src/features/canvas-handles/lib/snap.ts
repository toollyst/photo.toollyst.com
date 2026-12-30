import {
  type Placement,
  placementBounds,
  type Rect,
  type Size,
  type Snapped,
  type SnapScene,
  snapRect,
} from '@photo/engine';

import type { SnapMarksState } from '../ui/snap-marks';

/** Screen pixels within which a moved box snaps to a guide, an edge or a middle. */
export const SNAP = 6;

/** ⌘ (or Ctrl) held while dragging: nothing is landed on. */
export const goesFree = (event: { metaKey: boolean; ctrlKey: boolean }) =>
  event.metaKey || event.ctrlKey;

/** A box in 0–1 units of the picture, in its pixels. */
const inPixels = (rect: Rect, image: Size): Rect => ({
  x: rect.x * image.width,
  y: rect.y * image.height,
  width: rect.width * image.width,
  height: rect.height * image.height,
});

const marksOf = (
  { lines, gaps, slants }: Snapped,
  image: Size,
): SnapMarksState => ({
  lines,
  gaps,
  ...(slants ? { slants } : {}),
  frame: image,
});

/**
 * How much further a box being moved goes to land on what `scene` holds (in
 * the picture's pixels), in 0–1 units of a picture `image` big; `scale` is
 * screen pixels a picture pixel.
 */
export function snapMove(
  bounds: Rect,
  scene: SnapScene,
  image: Size,
  scale: number,
): { dx: number; dy: number; marks: SnapMarksState } {
  const snapped = snapRect(inPixels(bounds, image), scene, SNAP / scale);
  return {
    dx: snapped.dx / image.width,
    dy: snapped.dy / image.height,
    marks: marksOf(snapped, image),
  };
}

/** A box moved, landed by the upright box round what shows of it, turned, slanted or bent too. */
export function snapPlacement(
  placement: Placement,
  scene: SnapScene,
  image: Size,
  scale: number,
): { placement: Placement; marks: SnapMarksState } {
  const { dx, dy, marks } = snapMove(
    placementBounds(placement, image),
    scene,
    image,
    scale,
  );
  return {
    placement: { ...placement, x: placement.x + dx, y: placement.y + dy },
    marks,
  };
}

/**
 * An upright box being sized, its pulled sides landed: `signs` says which (−1
 * the left or top, 1 the right or bottom, 0 neither). `keep`: a corner keeps
 * its shape, so only the nearer of its sides lands. `centered`: the middle
 * stays, not the side across. All in 0–1 units of the picture.
 */
export function snapSize(
  to: Rect,
  signs: readonly [number, number],
  { keep, centered }: { keep: boolean; centered: boolean },
  scene: SnapScene,
  image: Size,
  scale: number,
): { rect: Rect; marks: SnapMarksState } {
  const [sx, sy] = signs;
  const side = (sign: number) => (sign ? [sign > 0 ? 1 : 0] : []);
  const land = (x: readonly number[], y: readonly number[]) =>
    snapRect(inPixels(to, image), scene, SNAP / scale, { x, y });
  const twice = centered ? 2 : 1;
  const place = (x: number, y: number): Rect => {
    const width = to.width * x;
    const height = to.height * y;
    const start = (sign: number, from: number, was: number, now: number) =>
      !sign || centered
        ? from + (was - now) / 2
        : sign > 0
          ? from
          : from + was - now;
    return {
      x: start(sx, to.x, to.width, width),
      y: start(sy, to.y, to.height, height),
      width,
      height,
    };
  };
  const all = land(side(sx), side(sy));
  const growX = 1 + (sx * all.dx * twice) / (to.width * image.width);
  const growY = 1 + (sy * all.dy * twice) / (to.height * image.height);
  if (!keep || !sx || !sy) {
    return {
      rect: place(Math.max(growX, 0), Math.max(growY, 0)),
      marks: marksOf(all, image),
    };
  }
  const [across, down] = [land(side(sx), []), land([], side(sy))];
  const byX =
    across.lines.length > 0 &&
    (!down.lines.length || Math.abs(across.dx) <= Math.abs(down.dy));
  const grow = byX ? growX : down.lines.length ? growY : 1;
  return {
    rect: place(grow, grow),
    marks: marksOf(byX ? across : down, image),
  };
}
