import { clamp, clampRect } from './geometry';
import type { Rect } from './types';
import { normalizePath, type PathData } from './vector-path';

/*
 * An area selection, as the marquee, lasso, Select Subject and the magic
 * wand make it in Photoshop: shapes added to, taken from or intersected
 * with each other in order, then softened and inverted. Positions are in
 * 0–1 units of the picture the layers draw on, so the same selection fits
 * a preview and the full size. It is a model, not pixels: the render worker
 * draws it when it is used (a mask, a fill, a cut, a copy), and when its
 * shapes are all outlines it can also be one vector path (`isVectorArea`).
 */

export const AREA_OPS = ['add', 'subtract', 'intersect'] as const;

/** Add: also this. Subtract: not this. Intersect: only where this is too. */
export type AreaOp = (typeof AREA_OPS)[number];

export type AreaShape =
  | { kind: 'rect'; rect: Rect }
  | { kind: 'ellipse'; rect: Rect }
  /** A freehand or polygon outline, closed, filled nonzero. */
  | { kind: 'lasso'; path: PathData }
  /**
   * The main subject, as the cutout model finds it: in the picture as it
   * shows, or in one layer drawn alone (`from`, a step or layer id).
   */
  | { kind: 'subject'; from?: string }
  /**
   * Pixels like the one at x, y (0–1): each channel within `tolerance`
   * (0–255) of it. Contiguous: only those joined to it, as the magic wand.
   * In the picture as it shows, or in one layer drawn alone (`from`).
   */
  | {
      kind: 'color';
      x: number;
      y: number;
      tolerance: number;
      contiguous: boolean;
      from?: string;
    }
  /** Where a layer (a step, or a layer's group id) draws, as it is shown. */
  | { kind: 'layer'; id: string }
  /**
   * An earlier selection, whole, with its own soft edge and inversion: what
   * a shape is added to once the selection was softened or inverted.
   */
  | { kind: 'area'; area: Area };

export type AreaPart = { op: AreaOp; shape: AreaShape };

export type Area = {
  /** In order: the first is usually added to nothing. */
  parts: AreaPart[];
  /** Soft edge, in % of the picture's shorter side (0–50), as masks have. */
  feather: number;
  /** Everything but the shapes. */
  invert: boolean;
};

/** Shapes that are outlines, which paper.js can combine into one path. */
export const VECTOR_AREA_KINDS: readonly AreaShape['kind'][] = [
  'rect',
  'ellipse',
  'lasso',
];

/**
 * Whether the area's shapes are all outlines (an earlier selection in it
 * hard-edged too), so it can be one vector path. Its own soft edge and
 * inversion a vector mask keeps as they are.
 */
export const isVectorArea = (area: Area): boolean =>
  area.parts.every(({ shape }) =>
    shape.kind === 'area'
      ? shape.area.feather === 0 && isVectorArea(shape.area)
      : VECTOR_AREA_KINDS.includes(shape.kind),
  );

/** Enough to combine by hand, bounded for storage. */
export const MAX_AREA_PARTS = 40;
/** Earlier selections inside each other, at most. */
const MAX_AREA_DEPTH = 8;
export const MAX_AREA_FEATHER = 50;
export const DEFAULT_TOLERANCE = 32;

const finite = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

const isRect = (value: unknown): value is Rect =>
  typeof value === 'object' &&
  value !== null &&
  ['x', 'y', 'width', 'height'].every((key) =>
    finite((value as Record<string, unknown>)[key]),
  );

const isId = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= 64;

/** A stored or given shape, made valid; null when it can't be. */
export function normalizeAreaShape(
  value: unknown,
  depth = 0,
): AreaShape | null {
  if (typeof value !== 'object' || value === null) return null;
  const raw = value as Record<string, unknown>;
  const from = isId(raw.from) ? { from: raw.from } : {};
  switch (raw.kind) {
    case 'rect':
    case 'ellipse':
      return isRect(raw.rect)
        ? { kind: raw.kind, rect: clampRect(raw.rect) }
        : null;
    case 'lasso': {
      const path = normalizePath(raw.path);
      // A lasso always closes, and needs three points to hold any area.
      const closed = (path ?? [])
        .filter((subpath) => subpath.points.length >= 3)
        .map((subpath) => ({ ...subpath, closed: true }));
      return closed.length ? { kind: 'lasso', path: closed } : null;
    }
    case 'subject':
      return { kind: 'subject', ...from };
    case 'color':
      if (!finite(raw.x) || !finite(raw.y)) return null;
      return {
        kind: 'color',
        x: clamp(raw.x, 0, 1),
        y: clamp(raw.y, 0, 1),
        tolerance: Math.round(
          clamp(
            finite(raw.tolerance) ? raw.tolerance : DEFAULT_TOLERANCE,
            0,
            255,
          ),
        ),
        contiguous: raw.contiguous !== false,
        ...from,
      };
    case 'layer':
      return isId(raw.id) ? { kind: 'layer', id: raw.id } : null;
    case 'area': {
      if (depth >= MAX_AREA_DEPTH) return null;
      const area = normalizeArea(raw.area, depth + 1);
      return area ? { kind: 'area', area } : null;
    }
    default:
      return null;
  }
}

/** A stored or given area, made valid: null when nothing in it is. */
export function normalizeArea(value: unknown, depth = 0): Area | null {
  if (typeof value !== 'object' || value === null) return null;
  const { parts, feather, invert } = value as Record<string, unknown>;
  if (!Array.isArray(parts)) return null;
  const kept: AreaPart[] = [];
  for (const part of parts.slice(-MAX_AREA_PARTS)) {
    if (typeof part !== 'object' || part === null) continue;
    const { op, shape } = part as Record<string, unknown>;
    const normal = normalizeAreaShape(shape, depth);
    if (!normal) continue;
    kept.push({
      op: AREA_OPS.includes(op as AreaOp) ? (op as AreaOp) : 'add',
      shape: normal,
    });
  }
  if (!kept.length) return null;
  return {
    parts: kept,
    feather: finite(feather) ? clamp(feather, 0, MAX_AREA_FEATHER) : 0,
    invert: invert === true,
  };
}
