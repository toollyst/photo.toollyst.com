// A shape drawn by a drag: a box from one corner to the other, or, of one
// that points somewhere (a line, an arrow), from its tail to its head,
// turned to lie between them. Worked out in the picture's pixels.

import type { FormValues, PathData, Placement, Size } from '@photo/engine';

import type { PhotoDocument, Step } from '../document';
import type { Edit } from '../edit';
import { addLayer } from '../layers/layers';
import { withinRange } from '../prop-range';
import { outlineInPixels } from './path-points';

export type DrawnShape =
  | 'rect'
  | 'ellipse'
  | 'polygon'
  | 'star'
  | 'bubble'
  | 'arrow'
  | 'line';

type XY = { x: number; y: number };

export type ShapeInput = {
  shape: DrawnShape;
  /** One corner and the one across, or a line's or an arrow's tail and head: 0–1 of the picture. */
  from: XY;
  to: XY;
  color: string;
  /** Filled with the color, or outlined in it (a line always is). */
  filled: boolean;
  /** How thick its outline is, % of the picture's shorter side. */
  width: number;
  /** What it has of its own: how many points, how deep, how round. */
  points?: number;
  depth?: number;
  radius?: number;
};

const NAMES: Record<DrawnShape, string> = {
  rect: 'Rectangle',
  ellipse: 'Ellipse',
  polygon: 'Polygon',
  star: 'Star',
  bubble: 'Speech bubble',
  arrow: 'Arrow',
  line: 'Line',
};

/** Whether it points from where the hand began to where it is. */
export const pointsOn = (shape: DrawnShape) =>
  shape === 'line' || shape === 'arrow';

/** How high an arrow is to its length, and at most to the picture's shorter side. */
const ARROW = { high: 0.4, most: 0.25 };

function placementOf(input: ShapeInput, frame: Size): Placement | null {
  const { shape, from, to, width } = input;
  const [dx, dy] = [
    (to.x - from.x) * frame.width,
    (to.y - from.y) * frame.height,
  ];
  if (!pointsOn(shape)) {
    if (!dx || !dy) return null;
    return {
      x: Math.min(from.x, to.x),
      y: Math.min(from.y, to.y),
      width: Math.abs(to.x - from.x),
      height: Math.abs(to.y - from.y),
      rotation: 0,
    };
  }
  const long = Math.hypot(dx, dy);
  if (!long) return null;
  const short = Math.min(frame.width, frame.height);
  const high =
    shape === 'line'
      ? Math.max(1, (width / 100) * short)
      : Math.min(long * ARROW.high, short * ARROW.most);
  const [w, h] = [long / frame.width, high / frame.height];
  return {
    x: (from.x + to.x - w) / 2,
    y: (from.y + to.y - h) / 2,
    width: w,
    height: h,
    rotation: (Math.atan2(dy, dx) * 180) / Math.PI,
  };
}

/** The values of the layer a drag makes; null when it is no size. */
function shapeValues(input: ShapeInput, frame: Size): FormValues | null {
  const placement = placementOf(input, frame);
  if (!placement) return null;
  const { shape, color, filled, points, depth, radius } = input;
  const outlined = shape === 'line' || !filled;
  return {
    shape,
    placement,
    fill: outlined ? 'transparent' : color,
    ...(outlined
      ? {
          stroke: color,
          strokeWidth: withinRange('shape', 'strokeWidth', input.width),
        }
      : {}),
    ...(points === undefined ? {} : { points }),
    ...(depth === undefined ? {} : { depth }),
    ...(radius === undefined ? {} : { radius }),
  };
}

const SHAPE_TOOL = 'layer:shape';

/** The outline a drag makes, in the picture's pixels, as it is drawn; null when it is no size. */
export function shapeLines(input: ShapeInput, frame: Size): PathData | null {
  const values = shapeValues(input, frame);
  if (!values) return null;
  const step: Step = { id: '', toolId: SHAPE_TOOL, values, enabled: true };
  return outlineInPixels(step, frame);
}

/** Draws a shape: a new layer, named by what it is. Its step's id is the result; null when it is dragged no size. */
export function drawShape(
  photo: PhotoDocument,
  input: ShapeInput,
  frame: Size,
  others: string[] = [],
): Edit<string> | null {
  const values = shapeValues(input, frame);
  const name = NAMES[input.shape];
  return (
    values && addLayer(photo, { toolId: SHAPE_TOOL, values, name }, others)
  );
}
