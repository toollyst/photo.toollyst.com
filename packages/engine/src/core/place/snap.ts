/*
 * Snapping, as Photoshop's Snap To and Illustrator's Smart Guides: a box
 * being moved lands on guides, other objects' edges and middles, the
 * artboards', the canvas's, the grid, and equal spacing between objects
 * in a row, when it comes within `tolerance` pixels of one. What it
 * landed on comes back as lines (and gaps) to show. All in pixels of the
 * canvas. Pure: the stage's drags and the agent's moves call the same.
 */

import type { Size } from '../types';

/** A guide: a line across the canvas at `at` pixels, upright (`x`) or level (`y`). */
export type Guide = { axis: 'x' | 'y'; at: number };

type XY = { x: number; y: number };

/** A guide on a slant: the line through a place, `angle` degrees clockwise from level as the screen has it. */
export type Slant = { x: number; y: number; angle: number };

/** Which way a slanted guide runs, a pixel long. */
const wayOf = ({ angle }: Slant): XY => {
  const turn = (angle * Math.PI) / 180;
  return { x: Math.cos(turn), y: Math.sin(turn) };
};

/** How a point gets onto a slanted guide by the shortest way; its length is how far off it is. */
export function ontoSlant(point: XY, slant: Slant): XY {
  const way = wayOf(slant);
  const off = (slant.y - point.y) * way.x - (slant.x - point.x) * way.y;
  return { x: -way.y * off, y: way.x * off };
}

/** Two places on a slanted guide, past the canvas on either side. */
export function slantAcross(slant: Slant, { width, height }: Size): [XY, XY] {
  const way = wayOf(slant);
  // As near the canvas's middle as it goes, and from there as far as is seen.
  const to = ontoSlant({ x: width / 2, y: height / 2 }, slant);
  const middle = { x: width / 2 + to.x, y: height / 2 + to.y };
  const far = width + height + Math.hypot(to.x, to.y);
  return [
    { x: middle.x - way.x * far, y: middle.y - way.y * far },
    { x: middle.x + way.x * far, y: middle.y + way.y * far },
  ];
}

/** A grid: lines `every` pixels, each space cut in `subdivisions`. */
export type SnapGrid = {
  every: number;
  subdivisions: number;
  /** A place its lines go through; the canvas's top left when none. */
  from?: { x: number; y: number };
};

export type SnapRect = { x: number; y: number; width: number; height: number };

/** A text's letters to line up with: upright lines at `x`, level ones at `y`, and the ink's box. */
export type SnapLetters = {
  box: SnapRect;
  x: readonly number[];
  y: readonly number[];
};

/** What there is to snap to. */
export type SnapScene = {
  canvas: Size;
  guides?: readonly Guide[];
  /** Guides on a slant: a corner, or the middle, lands on them. */
  slants?: readonly Slant[];
  artboards?: readonly SnapRect[];
  /** Other objects' boxes (not the one moving). */
  objects?: readonly SnapRect[];
  /** Letters that are there: where their ink begins and ends, and how high their lines are. */
  letters?: readonly SnapLetters[];
  /** Snapping to the grid, when on. */
  grid?: SnapGrid | null;
};

export type SnapKind =
  | 'guide'
  | 'object'
  | 'letters'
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
  /** The slanted guides landed on. */
  slants?: readonly Slant[];
};

/** Which wins when two are as near: the first. */
const ORDER: SnapKind[] = [
  'guide',
  'object',
  'letters',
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
  for (const { box, ...lines } of scene.letters ?? []) {
    const cross = crossOf(box, axis);
    for (const at of lines[axis]) {
      out.push({
        at,
        kind: 'letters',
        across: [cross.start, cross.start + cross.size],
      });
    }
  }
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

/** What of a box lands on a slanted guide: its corners and middle, or the corner that is pulled; a side alone has no one place. */
function slantPlaces(
  { x, y, width, height }: SnapRect,
  across: readonly number[],
  down: readonly number[],
): XY[] {
  const at = (u: number, v: number) => ({
    x: x + width * u,
    y: y + height * v,
  });
  if (across === EDGES_AND_MIDDLE && down === EDGES_AND_MIDDLE) {
    return [at(0, 0), at(1, 0), at(1, 1), at(0, 1), at(0.5, 0.5)];
  }
  return across.length === 1 && down.length === 1
    ? [at(across[0], down[0])]
    : [];
}

/** How little a slanted guide may lean the way a box still goes for it to be met there. */
const LEANS = 0.05;

/**
 * The move that puts one of `places` on the nearest slanted guide: the
 * shortest way, or, landed one way already (`free` says which way it still
 * goes), that way alone.
 */
function snapSlants(
  places: readonly XY[],
  slants: readonly Slant[],
  tolerance: number,
  free: 'both' | 'x' | 'y',
): XY | null {
  let best: XY | null = null;
  let least = tolerance;
  for (const slant of slants) {
    for (const place of places) {
      const to = ontoSlant(place, slant);
      let by = to;
      if (free !== 'both') {
        // Along one axis: as far as the line is off, over how it leans.
        const way = wayOf(slant);
        const lean = free === 'x' ? way.y : way.x;
        if (Math.abs(lean) < LEANS) continue;
        const off = to.y * way.x - to.x * way.y;
        by = free === 'x' ? { x: -off / lean, y: 0 } : { x: 0, y: off / lean };
      }
      const far = Math.hypot(by.x, by.y);
      if (far > least) continue;
      least = far;
      best = by;
    }
  }
  return best;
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
  const landed = {
    dx: x.d,
    dy: y.d,
    lines: [...x.lines, ...y.lines],
    gaps: [...x.gaps, ...y.gaps],
  };
  const { slants = [] } = scene;
  if (!slants.length) return landed;
  const places = slantPlaces(rect, across, down).map((place) => ({
    x: place.x + x.d,
    y: place.y + y.d,
  }));
  const stays = (axis: { d: number; lines: unknown[]; gaps: unknown[] }) =>
    axis.d !== 0 || axis.lines.length > 0 || axis.gaps.length > 0;
  const [onX, onY] = [stays(x), stays(y)];
  const by =
    onX && onY
      ? null
      : snapSlants(places, slants, tolerance, onX ? 'y' : onY ? 'x' : 'both');
  const to = by ?? { x: 0, y: 0 };
  const on = slants.filter((slant) =>
    places.some((place) => {
      const off = ontoSlant({ x: place.x + to.x, y: place.y + to.y }, slant);
      return Math.hypot(off.x, off.y) < 0.5;
    }),
  );
  return {
    ...landed,
    dx: landed.dx + to.x,
    dy: landed.dy + to.y,
    ...(on.length ? { slants: on } : {}),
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
