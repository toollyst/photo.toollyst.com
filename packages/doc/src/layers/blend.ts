import {
  matchPaths,
  type PathData,
  type PathPoint,
  type PathXY,
  type Size,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import type { PhotoDocument, Step } from '../document';
import { type Edit, toolStep } from '../edit';
import { PATH_TOOL } from '../read';
import { outlineOf, pathValues } from '../vector/paths';
import type { Paced } from './blend-pace';

/*
 * Illustrator's Blend: steps between two shapes, their boxes, colors,
 * strokes and outlines eased from one to the other. Two shapes of one
 * kind, two paths, or two texts blend as they are; other outlines blend as
 * paths, points added where one has fewer (`matchPaths`).
 */

/** Illustrator's most Specified Steps. */
export const MAX_BLEND_STEPS = 1000;

const HEX = /^#[0-9a-f]{6}([0-9a-f]{2})?$/i;

/** Part way from a to b, to five places as paths keep them. */
const mix = (a: number, b: number, t: number) =>
  Math.round((a + (b - a) * t) * 100000) / 100000;

function mixColor(a: string, b: string, t: number): string {
  const [x, y] = [a, b].map((hex) => Number.parseInt(hex.slice(1, 7), 16));
  const [p, q] = [a, b].map((hex) => Number.parseInt(hex.slice(7) || 'ff', 16));
  const channel = (shift: number) =>
    Math.round(mix((x >> shift) & 255, (y >> shift) & 255, t))
      .toString(16)
      .padStart(2, '0');
  const seen = Math.round(mix(p, q, t));
  return `#${channel(16)}${channel(8)}${channel(0)}${seen < 255 ? seen.toString(16).padStart(2, '0') : ''}`;
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function mixXY(a: PathXY, b: PathXY, t: number): PathXY {
  return { x: mix(a.x, b.x, t), y: mix(a.y, b.y, t) };
}

/** Two paths of the same shape (subpaths, points, closed) eased; null otherwise. */
function mixPath(a: PathData, b: PathData, t: number): PathData | null {
  if (a.length !== b.length) return null;
  const out: PathData = [];
  for (let s = 0; s < a.length; s++) {
    const [p, q] = [a[s], b[s]];
    if (p.closed !== q.closed || p.points.length !== q.points.length) {
      return null;
    }
    out.push({
      closed: p.closed,
      points: p.points.map((point, i): PathPoint => {
        const other = q.points[i];
        // A corner's missing handle sits on its point.
        const handle = (side: 'in' | 'out') =>
          point[side] || other[side]
            ? mixXY(point[side] ?? point, other[side] ?? other, t)
            : null;
        return {
          ...mixXY(point, other, t),
          in: handle('in'),
          out: handle('out'),
        };
      }),
    });
  }
  return out;
}

const isPath = (value: unknown): value is PathData =>
  Array.isArray(value) &&
  value.every((part) => isObject(part) && Array.isArray(part.points));

/** How far (0–1) each part of a step is from one end to the other. */
export type PartWay = Record<Paced, number>;

/** What is of a thing's colors: how much of them shows, too. */
const isOpacity = (key: string) => /opacity$/i.test(key);

const isBox = (value: Record<string, unknown>) =>
  ['x', 'y', 'width', 'height'].every((key) => typeof value[key] === 'number');

/** A box part way: its middle by where it is, the rest by its size. */
function mixBox(
  a: Record<string, unknown>,
  b: Record<string, unknown>,
  at: PartWay,
): Record<string, unknown> {
  const sized = mixFields(a, b, at);
  const middle = (axis: 'x' | 'y', side: 'width' | 'height') =>
    mix(
      Number(a[axis]) + Number(a[side]) / 2,
      Number(b[axis]) + Number(b[side]) / 2,
      at.place,
    ) -
    Number(sized[side]) / 2;
  return { ...sized, x: middle('x', 'width'), y: middle('y', 'height') };
}

const mixFields = (
  a: Record<string, unknown>,
  b: Record<string, unknown>,
  at: PartWay,
) =>
  Object.fromEntries(
    Object.keys(a).map((key) => [
      key,
      key in b
        ? blendValue(
            a[key],
            b[key],
            isOpacity(key) ? { ...at, shape: at.color } : at,
          )
        : a[key],
    ]),
  );

/**
 * A value part way (`at`, 0–1) from `a` to `b`: numbers, #rrggbb colors,
 * boxes and lists of them field by field, paths of the same shape; other
 * values are `a`'s for the first half, then `b`'s. Where it is, its shape
 * and its colors may each be as far as they are.
 */
export function blendValue(
  a: unknown,
  b: unknown,
  at: number | PartWay,
): unknown {
  const way = typeof at === 'number' ? { place: at, shape: at, color: at } : at;
  const t = way.shape;
  if (typeof a === 'number' && typeof b === 'number') return mix(a, b, t);
  if (
    typeof a === 'string' &&
    typeof b === 'string' &&
    HEX.test(a) &&
    HEX.test(b)
  ) {
    return mixColor(a, b, way.color);
  }
  if (isPath(a) && isPath(b)) return mixPath(a, b, t) ?? (t < 0.5 ? a : b);
  if (isObject(a) && isObject(b)) {
    return way.place !== t && isBox(a) && isBox(b)
      ? mixBox(a, b, way)
      : mixFields(a, b, way);
  }
  return t < 0.5 ? a : b;
}

/** Two paths' values, each path with the points the other has. */
function pointForPoint(
  from: Record<string, unknown>,
  to: Record<string, unknown>,
): { from: Record<string, unknown>; to: Record<string, unknown> } | null {
  const [p, q] = [from.path, to.path];
  if (!isPath(p) || !isPath(q)) return null;
  if (mixPath(p, q, 0)) return { from, to };
  const both = matchPaths(p, q);
  return (
    both && { from: { ...from, path: both[0] }, to: { ...to, path: both[1] } }
  );
}

/** Why two things can't blend: letters only with letters, and only what has an outline. */
export type BlendProblem = 'text' | 'outline';

/** What keeps two steps from blending; null when they do. */
export function blendProblem(
  a: Step,
  b: Step,
  frame: Size,
): BlendProblem | null {
  if (blendable(a, b, frame)) return null;
  return a.toolId === 'layer:text' || b.toolId === 'layer:text'
    ? 'text'
    : 'outline';
}

/** The two steps' values as one kind can hold, or null when they can't blend. */
export function blendable(
  a: Step,
  b: Step,
  frame: Size,
): {
  toolId: string;
  from: Record<string, unknown>;
  to: Record<string, unknown>;
} | null {
  const same =
    a.toolId === b.toolId &&
    ['layer:shape', 'layer:path', 'layer:text'].includes(a.toolId) &&
    (a.toolId !== 'layer:shape' || a.values.shape === b.values.shape);
  if (same) {
    const values = { from: a.values, to: b.values };
    return {
      toolId: a.toolId,
      ...((a.toolId === PATH_TOOL && pointForPoint(a.values, b.values)) ||
        values),
    };
  }
  const [p, q] = [a, b].map((step) => {
    if (step.toolId === PATH_TOOL) return step.values;
    const outline = outlineOf(step, frame);
    return outline
      ? pathValues(outline.props, outline.path, outline.box)
      : null;
  });
  const both = p && q && pointForPoint(p, q);
  return both && { toolId: PATH_TOOL, ...both };
}

/**
 * `count` steps between `from` and `to` (Illustrator's Blend, specified
 * steps), just above `from` on its layer. One undo; the new steps' ids.
 * Null when the two can't blend (a text and a shape) or `count` is past Illustrator's most, 1000.
 */
export function blendSteps(
  photo: PhotoDocument,
  {
    from,
    to,
    count,
    frame,
  }: { from: string; to: string; count: number; frame: Size },
): Edit<string[]> | null {
  const a = photo.steps.find((step) => step.id === from);
  const b = photo.steps.find((step) => step.id === to);
  if (!a || !b || a === b) return null;
  const both = blendable(a, b, frame);
  const tool = both && getTool(both.toolId);
  if (!both || !tool) return null;
  if (Math.round(count) > MAX_BLEND_STEPS) return null;
  const n = Math.max(1, Math.round(count));
  const made = Array.from({ length: n }, (_, i) =>
    toolStep(
      tool,
      blendValue(both.from, both.to, (i + 1) / (n + 1)) as Record<
        string,
        unknown
      >,
      [],
      a.groupId,
    ),
  );
  const at = photo.steps.indexOf(a);
  return {
    label: 'Blend',
    steps: [
      ...photo.steps.slice(0, at + 1),
      ...made,
      ...photo.steps.slice(at + 1),
    ],
    selection: photo.selection,
    result: made.map((step) => step.id),
  };
}
