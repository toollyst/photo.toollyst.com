import {
  applyAffine,
  multiplyAffine,
  type PathData,
  type Placement,
  pathExtent,
  pathInto,
  type Rect,
  rotateAffine,
  type Size,
  translateAffine,
} from '@photo/engine';

/*
 * Putting something drawn in pixels into a layer's box: a box (turned
 * about a point) as a placement, and a path as a path layer's points in
 * the box around it. Every edit that makes a box or a path layer from
 * pixels (Combine shapes, text to shapes, SVG import, the pen, a filled
 * selection) puts it in place here.
 */

/** The smallest side a placement has, a share of the picture (clampPlacement). */
export const MIN_SIDE = 0.01;

/** What a box too small is grown to: a little over, so it never clamps. */
const GROWN = MIN_SIDE * 1.01;

/** No turn: a box drawn upright, where it is. */
const UPRIGHT = { cx: 0, cy: 0, angle: 0 };

/**
 * A box in pixels around (cx, cy) turned by `angle` (radians), given as a
 * rectangle before turning (relative to cx, cy): as a placement in 0–1
 * units of `frame`, made no smaller than a placement can be (grown about
 * its middle). `rect` is the box after growing, in the units given.
 */
export function turnedPlacement(
  rect: Rect,
  turn: { cx: number; cy: number; angle: number },
  frame: Size,
): { placement: Placement; rect: Rect } {
  const width = Math.max(rect.width, frame.width * GROWN);
  const height = Math.max(rect.height, frame.height * GROWN);
  const grown = {
    x: rect.x - (width - rect.width) / 2,
    y: rect.y - (height - rect.height) / 2,
    width,
    height,
  };
  // Its middle, turned and moved as the box is.
  const [cx, cy] = applyAffine(
    multiplyAffine(
      translateAffine(turn.cx, turn.cy),
      rotateAffine((turn.angle * 180) / Math.PI),
    ),
    grown.x + width / 2,
    grown.y + height / 2,
  );
  return {
    placement: {
      x: (cx - width / 2) / frame.width,
      y: (cy - height / 2) / frame.height,
      width: width / frame.width,
      height: height / frame.height,
      rotation: Math.round(((turn.angle * 180) / Math.PI) * 10) / 10,
    },
    rect: grown,
  };
}

/**
 * A path in pixels of `frame` (relative to `turn`'s cx, cy and unturned,
 * when given) as a path layer takes it: its points in 0–1 units of the box
 * around them, and that box as a placement, turned with `turn`. A flat
 * path (a straight line) gets the smallest box a placement has, about its
 * middle. For a path in 0–1 units of the picture, `frame` is 1 × 1.
 */
export function placePath(
  path: PathData,
  frame: Size,
  turn: { cx: number; cy: number; angle: number } = UPRIGHT,
): { path: PathData; placement: Placement } {
  const { placement, rect } = turnedPlacement(pathExtent(path), turn, frame);
  return { path: pathInto(path, rect), placement };
}
