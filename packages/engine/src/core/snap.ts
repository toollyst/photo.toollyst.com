/*
 * Snapping, as Photoshop's Snap To and Illustrator's Smart Guides: a box
 * being moved lands on guides, other objects' edges and middles, the
 * artboards', the canvas's, the grid, and equal spacing between objects
 * in a row, when it comes within `tolerance` pixels of one. What it
 * landed on comes back as lines (and gaps) to show. All in pixels of the
 * canvas. Pure: the stage's drags and the agent's moves call the same.
 */

import type { Size } from './types';

/** A guide: a line across the canvas at `at` pixels, upright (`x`) or level (`y`). */
export type Guide = { axis: 'x' | 'y'; at: number };

/** A grid: lines `every` pixels, each space cut in `subdivisions`. */
export type SnapGrid = {
  every: number;
  subdivisions: number;
  /** A place its lines go through; the canvas's top left when none. */
  from?: { x: number; y: number };
};

export type SnapRect = { x: number; y: number; width: number; height: number };

/** What there is to snap to. */
export type SnapScene = {
  canvas: Size;
  guides?: readonly Guide[];
  artboards?: readonly SnapRect[];
  /** Other objects' boxes (not the one moving). */
  objects?: readonly SnapRect[];
  /** Snapping to the grid, when on. */
  grid?: SnapGrid | null;
};

export type SnapKind =
  | 'guide'
  | 'object'
  | 'spacing'
  | 'artboard'
  | 'canvas'
  | 'grid';

/** A line landed on: upright (`x`) at `at`, from `from` to `to` down; level (`y`) across. */
export type SnapLine = {
  axis: 'x' | 'y';
  at: number;
  from: number;
  to: number;
  kind: SnapKind;
};

/** A space between two things along `axis`, from `from` to `to`, measured at `at` across. */
export type SnapGap = { axis: 'x' | 'y'; from: number; to: number; at: number };

export type Snapped = {
  dx: number;
  dy: number;
  lines: SnapLine[];
  gaps: SnapGap[];
};

/** Which wins when two are as near: the first. */
const ORDER: SnapKind[] = [
  'guide',
  'object',
  'spacing',
  'artboard',
  'canvas',
  'grid',
];

type Axis = 'x' | 'y';
type Span = { start: number; size: number };
type Target = { at: number; kind: SnapKind; across: [number, number] };

const along = (rect: SnapRect, axis: Axis): Span =>
  axis === 'x'
    ? { start: rect.x, size: rect.width }
    : { start: rect.y, size: rect.height };
const crossOf = (rect: SnapRect, axis: Axis): Span =>
  along(rect, axis === 'x' ? 'y' : 'x');

/** Each line on an axis there is to land on, with how far it reaches across. */
function targets(scene: SnapScene, axis: Axis): Target[] {
  const size = axis === 'x' ? scene.canvas.width : scene.canvas.height;
  const across = axis === 'x' ? scene.canvas.height : scene.canvas.width;
  const out: Target[] = [];
  for (const guide of scene.guides ?? []) {
    if (guide.axis === axis) {
      out.push({ at: guide.at, kind: 'guide', across: [0, across] });
    }
  }
  const edges = (rect: SnapRect, kind: SnapKind) => {
    const { start, size: length } = along(rect, axis);
    const cross = crossOf(rect, axis);
    for (const at of [start, start + length / 2, start + length]) {
      out.push({ at, kind, across: [cross.start, cross.start + cross.size] });
    }
  };
  for (const rect of scene.objects ?? []) edges(rect, 'object');
  for (const rect of scene.artboards ?? []) edges(rect, 'artboard');
  for (const at of [0, size / 2, size]) {
    out.push({ at, kind: 'canvas', across: [0, across] });
  }
  return out;
}

type Candidate = { d: number; kind: SnapKind; gaps: SnapGap[] };

const better = (a: Candidate, b: Candidate | null) =>
  !b ||
  Math.abs(a.d) < Math.abs(b.d) - 1e-9 ||
  (Math.abs(Math.abs(a.d) - Math.abs(b.d)) <= 1e-9 &&
    ORDER.indexOf(a.kind) < ORDER.indexOf(b.kind));

/**
 * Equal spacing in a row (Illustrator's smart guides): the box's place
 * that makes its space to a neighbour the same as one between two others
 * in the row, or the same on both sides.
 */
function spacing(
  rect: SnapRect,
  objects: readonly SnapRect[],
  axis: Axis,
): Candidate[] {
  const box = along(rect, axis);
  const cross = crossOf(rect, axis);
  const overlaps = (a: Span, b: Span) =>
    a.start < b.start + b.size && b.start < a.start + a.size;
  const row = objects
    .filter((each) => overlaps(crossOf(each, axis), cross))
    .map((each) => ({ ...along(each, axis), cross: crossOf(each, axis) }))
    .sort((a, b) => a.start - b.start);
  const middle = box.start + box.size / 2;
  const before = row
    .filter((each) => each.start + each.size <= middle)
    .sort((a, b) => b.start + b.size - (a.start + a.size))[0];
  const after = row.filter((each) => each.start >= middle)[0];
  const at = cross.start + cross.size / 2;
  // The spaces between things side by side in the row.
  const spaces: SnapGap[] = [];
  for (let i = 0; i + 1 < row.length; i++) {
    const a = row[i];
    const b = row[i + 1];
    const from = a.start + a.size;
    if (b.start > from && overlaps(a.cross, b.cross)) {
      const level = Math.max(a.cross.start, b.cross.start);
      const end = Math.min(
        a.cross.start + a.cross.size,
        b.cross.start + b.cross.size,
      );
      spaces.push({ axis, from, to: b.start, at: (level + end) / 2 });
    }
  }
  const out: Candidate[] = [];
  for (const space of spaces) {
    const gap = space.to - space.from;
    if (before) {
      const from = before.start + before.size;
      out.push({
        d: from + gap - box.start,
        kind: 'spacing',
        gaps: [space, { axis, from, to: from + gap, at }],
      });
    }
    if (after) {
      out.push({
        d: after.start - gap - (box.start + box.size),
        kind: 'spacing',
        gaps: [space, { axis, from: after.start - gap, to: after.start, at }],
      });
    }
  }
  if (before && after) {
    const from = before.start + before.size;
    const room = after.start - from - box.size;
    if (room >= 0) {
      const start = from + room / 2;
      out.push({
        d: start - box.start,
        kind: 'spacing',
        gaps: [
          { axis, from, to: start, at },
          { axis, from: start + box.size, to: after.start, at },
        ],
      });
    }
  }
  return out;
}

/** The parts of a box that land, 0–1 along it: both edges and the middle. */
const EDGES_AND_MIDDLE = [0, 0.5, 1];

/** The nearest place to land along one axis, within `tolerance`. */
function snapAxis(
  rect: SnapRect,
  scene: SnapScene,
  axis: Axis,
  tolerance: number,
  parts: readonly number[],
): { d: number; lines: SnapLine[]; gaps: SnapGap[] } {
  if (!parts.length) return { d: 0, lines: [], gaps: [] };
  const box = along(rect, axis);
  const offsets = parts.map((part) => box.size * part);
  const lines = targets(scene, axis);
  let best: Candidate | null = null;
  const consider = (candidate: Candidate) => {
    if (Math.abs(candidate.d) <= tolerance && better(candidate, best)) {
      best = candidate;
    }
  };
  for (const target of lines) {
    for (const offset of offsets) {
      consider({
        d: target.at - (box.start + offset),
        kind: target.kind,
        gaps: [],
      });
    }
  }
  if (scene.grid && scene.grid.every > 0) {
    const step = scene.grid.every / Math.max(1, scene.grid.subdivisions);
    const from = scene.grid.from?.[axis] ?? 0;
    for (const offset of offsets) {
      const at = box.start + offset - from;
      consider({
        d: Math.round(at / step) * step - at,
        kind: 'grid',
        gaps: [],
      });
    }
  }
  // A side that is pulled changes the box, which has no space to keep yet.
  if (parts === EDGES_AND_MIDDLE) {
    for (const candidate of spacing(rect, scene.objects ?? [], axis)) {
      consider(candidate);
    }
  }
  const found = best as Candidate | null;
  if (!found) return { d: 0, lines: [], gaps: [] };
  // Every line the box now lies on, reaching over both.
  const cross = crossOf(rect, axis);
  const landed: SnapLine[] = [];
  for (const target of lines) {
    const on = offsets.some(
      (offset) => Math.abs(box.start + found.d + offset - target.at) < 0.5,
    );
    if (!on) continue;
    landed.push({
      axis,
      at: target.at,
      from: Math.min(cross.start, target.across[0]),
      to: Math.max(cross.start + cross.size, target.across[1]),
      kind: target.kind,
    });
  }
  return { d: found.d, lines: landed, gaps: found.gaps };
}

/**
 * Where a box (`rect`, as it would be after the move) lands: the move to
 * add to land, and what it landed on. `parts` are what of it lands, 0–1
 * across and down it: its edges and middle, or the side that is pulled.
 * Nothing within `tolerance`: no move.
 */
export function snapRect(
  rect: SnapRect,
  scene: SnapScene,
  tolerance: number,
  {
    x: across = EDGES_AND_MIDDLE,
    y: down = EDGES_AND_MIDDLE,
  }: { x?: readonly number[]; y?: readonly number[] } = {},
): Snapped {
  const x = snapAxis(rect, scene, 'x', tolerance, across);
  const y = snapAxis(rect, scene, 'y', tolerance, down);
  return {
    dx: x.d,
    dy: y.d,
    lines: [...x.lines, ...y.lines],
    gaps: [...x.gaps, ...y.gaps],
  };
}

/** Where a point lands (a path's point, a guide dragged): as `snapRect` with a box of no size. */
export const snapPoint = (
  point: { x: number; y: number },
  scene: SnapScene,
  tolerance: number,
): Snapped =>
  snapRect({ ...point, width: 0, height: 0 }, scene, tolerance, {
    x: [0],
    y: [0],
  });

/** The lines of a grid over the canvas, upright then level, to draw; none finer than can be told apart. */
export function gridLines(
  grid: SnapGrid,
  canvas: Size,
): { x: number[]; y: number[]; major: number } {
  const step = grid.every / Math.max(1, grid.subdivisions);
  const lines = (size: number, from = 0) => {
    if (!(step > 0) || size / step > 2000) return [];
    const first = from - Math.floor(from / step) * step;
    const count = Math.floor((size - first) / step + 1e-6) + 1;
    return Array.from(
      { length: Math.max(0, count) },
      (_, i) => Math.round((first + i * step) * 1000) / 1000,
    );
  };
  return {
    x: lines(canvas.width, grid.from?.x),
    y: lines(canvas.height, grid.from?.y),
    major: grid.every,
  };
}
