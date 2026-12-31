import { mapPath, type PathData, type PathXY } from '../path/vector-path';
import {
  type Affine,
  affinePoint,
  invertAffine,
  multiplyAffine,
  rotateAffine,
  scaleAffine,
  skewXAffine,
  skewYAffine,
  translateAffine,
} from '../place/affine';
import { MAX_SKEW } from '../place/placement';
import type { Rect, Size } from '../types';
import {
  type Area,
  type AreaShape,
  isOutlineArea,
  normalizeArea,
  normalizeAreaModify,
} from './area';

/*
 * Photoshop's Select › Transform Selection: the selection's edge moved,
 * scaled, turned and slanted, not the pixels in it. A selection of outlines
 * (marquee, lasso) has its points moved, so it stays outlines; any other
 * (a subject, a color, a painted mask) is drawn as it was and then moved
 * as a whole (the `moved` shape). The move is made in the picture's pixels,
 * so a turn is a turn on a picture of any shape, and kept in its 0–1 units.
 * Pure.
 */

export type AreaTransform = {
  /** Moved by, 0–1 of the picture's width and height. */
  x?: number;
  y?: number;
  /** Width and height, % of what they were (100 is as is; less than 0 flips). */
  scaleX?: number;
  scaleY?: number;
  /** Degrees, clockwise. */
  rotate?: number;
  /** Slants, degrees. */
  skewX?: number;
  skewY?: number;
  /**
   * Where it scales and turns about, 0–1 of the picture. By default the
   * middle of the selection's outlines, else of the picture.
   */
  origin?: PathXY;
};

const EPSILON = 1e-9;

const number = (value: number | undefined, fallback: number) =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback;

/**
 * The transform as a map of 0–1 units of a picture `frame` big: scaled,
 * slanted, turned about `origin`, then moved. Null when it does nothing
 * or flattens the selection.
 */
export function areaTransformMatrix(
  transform: AreaTransform,
  frame: Size,
  origin: PathXY,
): Affine | null {
  const { width: W, height: H } = frame;
  const scaleX = number(transform.scaleX, 100) / 100;
  const scaleY = number(transform.scaleY, 100) / 100;
  const skewX = number(transform.skewX, 0);
  const skewY = number(transform.skewY, 0);
  // Past MAX_SKEW (at 90) the selection flattens.
  if (Math.abs(skewX) > MAX_SKEW || Math.abs(skewY) > MAX_SKEW) return null;
  const o = { x: origin.x * W, y: origin.y * H };
  // In pixels: about the origin, scaled, slanted, turned, then moved.
  let pixels = translateAffine(-o.x, -o.y);
  pixels = multiplyAffine(scaleAffine(scaleX, scaleY), pixels);
  pixels = multiplyAffine(skewYAffine(skewY), pixels);
  pixels = multiplyAffine(skewXAffine(skewX), pixels);
  pixels = multiplyAffine(rotateAffine(number(transform.rotate, 0)), pixels);
  pixels = multiplyAffine(
    translateAffine(
      o.x + number(transform.x, 0) * W,
      o.y + number(transform.y, 0) * H,
    ),
    pixels,
  );
  // The same map in 0–1 units.
  const [a, b, c, d, e, f] = pixels;
  const matrix: Affine = [a, (b * W) / H, (c * H) / W, d, e / W, f / H];
  if (!invertAffine(matrix)) return null;
  const identity = [1, 0, 0, 1, 0, 0];
  return matrix.every((n, i) => Math.abs(n - identity[i]) < EPSILON)
    ? null
    : matrix;
}

/** A 0–1 map of a picture `frame` big as its pixels, for the canvas. */
export const areaMatrixPixels = (
  [a, b, c, d, e, f]: Affine,
  frame: Size,
): Affine => [
  a,
  (b * frame.height) / frame.width,
  (c * frame.width) / frame.height,
  d,
  e * frame.width,
  f * frame.height,
];

/** A number a hair off a whole one, as that: pixels land on pixels. */
const whole = (n: number) =>
  Math.abs(n - Math.round(n)) < 1e-6 ? Math.round(n) + 0 : n;

/**
 * A 0–1 map onto a picture `frame` big, from the pixels of a drawing `size`
 * big that is what it moves: on whole pixels where it is by them alone, so
 * what a crop or a quarter turn moved is the same pixels.
 */
export const areaMatrixFrom = (
  [a, b, c, d, e, f]: Affine,
  frame: Size,
  size: Size,
): Affine => [
  whole((a * frame.width) / size.width),
  whole((b * frame.height) / size.width),
  whole((c * frame.width) / size.height),
  whole((d * frame.height) / size.height),
  whole(e * frame.width),
  whole(f * frame.height),
];

/** How large the picture was that a map onto one `frame` big moves by turning and cropping it alone. */
export const movedFrom = ([a, b, c, d]: Affine, frame: Size): Size => ({
  width: Math.max(1, Math.round(Math.hypot(a * frame.width, b * frame.height))),
  height: Math.max(
    1,
    Math.round(Math.hypot(c * frame.width, d * frame.height)),
  ),
});

/** An ellipse filling `rect`, as four curves. */
function ellipsePath({ x, y, width, height }: Rect): PathData {
  const k = 0.5522847498;
  const [cx, cy, rx, ry] = [
    x + width / 2,
    y + height / 2,
    width / 2,
    height / 2,
  ];
  return [
    {
      closed: true,
      points: [
        {
          x: cx,
          y: y,
          in: { x: cx - rx * k, y },
          out: { x: cx + rx * k, y },
        },
        {
          x: x + width,
          y: cy,
          in: { x: x + width, y: cy - ry * k },
          out: { x: x + width, y: cy + ry * k },
        },
        {
          x: cx,
          y: y + height,
          in: { x: cx + rx * k, y: y + height },
          out: { x: cx - rx * k, y: y + height },
        },
        {
          x,
          y: cy,
          in: { x, y: cy + ry * k },
          out: { x, y: cy - ry * k },
        },
      ],
    },
  ];
}

const boxPath = ({ x, y, width, height }: Rect): PathData => [
  {
    closed: true,
    points: [
      { x, y },
      { x: x + width, y },
      { x: x + width, y: y + height },
      { x, y: y + height },
    ],
  },
];

/** An outline shape (or earlier outlines) through `matrix`. */
function movedShape(shape: AreaShape, matrix: Affine): AreaShape {
  const square = Math.abs(matrix[1]) < EPSILON && Math.abs(matrix[2]) < EPSILON;
  switch (shape.kind) {
    case 'rect':
    case 'ellipse': {
      const a = affinePoint(matrix, shape.rect);
      const b = affinePoint(matrix, {
        x: shape.rect.x + shape.rect.width,
        y: shape.rect.y + shape.rect.height,
      });
      const rect = {
        x: Math.min(a.x, b.x),
        y: Math.min(a.y, b.y),
        width: Math.abs(b.x - a.x),
        height: Math.abs(b.y - a.y),
      };
      // Neither turned nor slanted, it is a box still, wherever it is.
      if (square) return { ...shape, rect };
      const { rect: _, ...kept } = shape;
      const path =
        shape.kind === 'rect' ? boxPath(shape.rect) : ellipsePath(shape.rect);
      return {
        ...kept,
        kind: 'lasso',
        path: mapPath(path, (p) => affinePoint(matrix, p)),
      };
    }
    case 'lasso':
      return {
        ...shape,
        path: mapPath(shape.path, (p) => affinePoint(matrix, p)),
      };
    case 'area':
      return { kind: 'area', area: movedOutlines(shape.area, matrix) };
    default:
      return shape;
  }
}

const movedOutlines = (area: Area, matrix: Affine): Area => ({
  ...area,
  parts: area.parts.map((part) => ({
    ...part,
    shape: movedShape(part.shape, matrix),
  })),
});

/** The box round what an area of outlines adds (its handles too); null when none. */
function outlineBox(area: Area): Rect | null {
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  const take = ({ x, y }: PathXY) => {
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  };
  const visit = (each: Area) => {
    for (const { op, shape } of each.parts) {
      if (op !== 'add' && op !== 'intersect') continue;
      if (shape.kind === 'rect' || shape.kind === 'ellipse') {
        take(shape.rect);
        take({
          x: shape.rect.x + shape.rect.width,
          y: shape.rect.y + shape.rect.height,
        });
      } else if (shape.kind === 'lasso') {
        for (const { points } of shape.path) {
          for (const point of points) {
            take(point);
            if (point.in) take(point.in);
            if (point.out) take(point.out);
          }
        }
      } else if (shape.kind === 'area') visit(shape.area);
    }
  };
  visit(area);
  return Number.isFinite(left)
    ? { x: left, y: top, width: right - left, height: bottom - top }
    : null;
}

/**
 * A selection as its shape, whatever made it, and what its edge is given
 * over that: how far it is moved, its softness, its inversion and the color
 * it loses. Those are pixels: they stay as they are when the shape is moved
 * or scaled.
 */
export function shapeAndEdge(area: Area): { shape: Area; edge: Area } {
  const { shown, ...of } = area;
  const changes = [...(area.modify ?? [])];
  const last = changes.at(-1);
  let move = 0;
  let soft: true | undefined;
  if (last?.kind === 'edge' && !last.within) {
    ({ move, soft } = last);
    const rest = normalizeAreaModify({ ...last, move: 0, soft: undefined });
    changes.splice(-1, 1, ...(rest ? [rest] : []));
  }
  const over = normalizeAreaModify({ kind: 'edge', move, soft });
  return {
    shape: {
      parts: area.parts,
      ...(shown ? { shown } : {}),
      feather: 0,
      invert: false,
      ...(changes.length ? { modify: changes } : {}),
    },
    edge: {
      ...of,
      parts: [],
      modify: over ? [over] : [],
    },
  };
}

/**
 * The selection transformed (Transform Selection): outlines point by point,
 * anything else drawn as it was and moved as a whole. How far its edge is
 * moved and how soft it is stay as many pixels, and an inverted one has
 * what it leaves out transformed. Null when nothing changes or it would
 * flatten.
 */
export function transformArea(
  area: Area,
  transform: AreaTransform,
  frame: Size,
): Area | null {
  const { shape } = shapeAndEdge(area);
  const box = isOutlineArea(shape) ? outlineBox(shape) : null;
  const origin =
    transform.origin ??
    (box
      ? { x: box.x + box.width / 2, y: box.y + box.height / 2 }
      : { x: 0.5, y: 0.5 });
  const matrix = areaTransformMatrix(transform, frame, origin);
  return matrix && mapArea(area, matrix);
}

/** The same by a map of 0–1 of the picture: many moves one after another are one. */
export function mapArea(area: Area, matrix: Affine): Area | null {
  const { shape, edge } = shapeAndEdge(area);
  if (isOutlineArea(shape)) {
    return normalizeArea({
      ...edge,
      parts: movedOutlines(shape, matrix).parts,
    });
  }
  // Moved again: one map after the other, not one inside another.
  const [only] = shape.parts;
  const moved: AreaShape =
    shape.parts.length === 1 &&
    only.op === 'add' &&
    only.shape.kind === 'moved' &&
    !shape.modify?.length
      ? {
          ...only.shape,
          matrix: multiplyAffine(matrix, only.shape.matrix),
        }
      : { kind: 'moved', area: shape, matrix };
  return normalizeArea({ ...edge, parts: [{ op: 'add', shape: moved }] });
}

/** A map of a picture's pixels as one of 0–1 of it: `areaMatrixPixels` back. */
export const areaMatrixShares = (
  [a, b, c, d, e, f]: Affine,
  { width, height }: Size,
): Affine => [
  a,
  (b * width) / height,
  (c * height) / width,
  d,
  e / width,
  f / height,
];

/** A map of 0–1 units conjugated by another (`point`): the same move after it. */
export function reframeMatrix(matrix: Affine, point: Affine): Affine {
  const back = invertAffine(point);
  return back ? multiplyAffine(multiplyAffine(point, matrix), back) : matrix;
}
