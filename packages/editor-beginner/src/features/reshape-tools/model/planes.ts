import type { Step } from '@photo/doc';
import type { Stroke } from '@photo/engine';
import { create } from 'zustand';

import type { XY } from '../../../shared/lib/stage/drag-on-stage';

/*
 * The planes of a perspective warp as a hand has them: laid along the walls
 * first, then their corners moved. A corner two of them share moves with
 * both, so walls that meet go on meeting.
 */

/** Its corners, 0–1, clockwise from the top left. */
export type Quad = readonly XY[];
/** Planes as they lie on the picture, and where their corners went. */
export type Planes = { laid: readonly Quad[]; moved: readonly Quad[] };

/** What a hand does with them: lays them, or moves what is laid. */
export type PlanePhase = 'lay' | 'move';

type InHand = {
  phase: PlanePhase;
  /** The plane picked: what Delete takes. */
  picked: number | null;
};
const FIRST: InHand = { phase: 'lay', picked: null };

export const usePlanesHand = create<
  Readonly<Record<string, InHand | undefined>>
>(() => ({}));

export const planesHand = (
  hands: Readonly<Record<string, InHand | undefined>>,
  photoId: string,
): InHand => hands[photoId] ?? FIRST;

export const setPlanesHand = (photoId: string, set: Partial<InHand>) =>
  usePlanesHand.setState((all) => ({
    [photoId]: { ...planesHand(all, photoId), ...set },
  }));

const quadOf = ({ points }: Stroke): Quad =>
  [0, 2, 4, 6].map((i) => ({ x: points[i], y: points[i + 1] }));

const strokesIn = (value: unknown): Stroke[] =>
  Array.isArray(value)
    ? (value as Stroke[]).filter(({ points }) => points.length >= 8)
    : [];

export function planesIn(step: Step | null): Planes {
  const laid = strokesIn(step?.values.planes).map(quadOf);
  const moved = strokesIn(step?.values.warped).map(quadOf);
  return { laid, moved: laid.map((quad, i) => moved[i] ?? quad) };
}

export const quadStroke = (quad: Quad): Stroke => ({
  erase: false,
  size: 1,
  points: quad.flatMap(({ x, y }) => [x, y]),
});

/** As the layer keeps them. */
export const planeValues = ({ laid, moved }: Planes) => ({
  planes: laid.map(quadStroke),
  warped: moved.map(quadStroke),
});

/** The planes with one taken out. */
export const withoutPlane = (
  { laid, moved }: Planes,
  plane: number,
): Planes => ({
  laid: laid.filter((_, i) => i !== plane),
  moved: moved.filter((_, i) => i !== plane),
});

/** So near, two corners are one. */
const ONE = 1e-6;
const same = (a: XY, b: XY) =>
  Math.abs(a.x - b.x) < ONE && Math.abs(a.y - b.y) < ONE;

/** A corner of one of them. */
export type CornerAt = { plane: number; corner: number };

/** That corner, and those of others laid on the same place. */
export const cornersWith = (
  laid: readonly Quad[],
  { plane, corner }: CornerAt,
): CornerAt[] => {
  const at = laid[plane][corner];
  return laid.flatMap((quad, p) =>
    quad.flatMap((each, c) =>
      (p === plane && c === corner) || (p !== plane && same(each, at))
        ? [{ plane: p, corner: c }]
        : [],
    ),
  );
};

const withCorners = (
  quads: readonly Quad[],
  at: readonly CornerAt[],
  to: (was: XY) => XY,
): Quad[] =>
  quads.map((quad, p) =>
    quad.map((was, c) =>
      at.some(({ plane, corner }) => plane === p && corner === c)
        ? to(was)
        : was,
    ),
  );

/** A corner moved where it goes to, with those that share it. */
export const moveCorner = (
  { laid, moved }: Planes,
  at: CornerAt,
  to: XY,
): Planes => ({
  laid,
  moved: withCorners(moved, cornersWith(laid, at), () => to),
});

/** A corner laid elsewhere, with those that share it; where it went goes as far along. */
export function layCorner(
  { laid, moved }: Planes,
  at: CornerAt,
  to: XY,
): Planes {
  const all = cornersWith(laid, at);
  const was = laid[at.plane][at.corner];
  const by = { x: to.x - was.x, y: to.y - was.y };
  return {
    laid: withCorners(laid, all, () => to),
    moved: withCorners(moved, all, ({ x, y }) => ({
      x: x + by.x,
      y: y + by.y,
    })),
  };
}

/** Whether four corners go round clockwise with none of them dented in: a plane seen from somewhere. */
export function isPlane(quad: Quad): boolean {
  return quad.every((a, i) => {
    const b = quad[(i + 1) % 4];
    const c = quad[(i + 2) % 4];
    return (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x) > 1e-7;
  });
}

export const isGood = ({ laid, moved }: Planes) =>
  laid.every(isPlane) && moved.every(isPlane);

/** The corner of another plane within `reach` (how far apart two places are, by `far`) of `at`; null when none is. */
export function nearCorner(
  laid: readonly Quad[],
  at: XY,
  reach: number,
  far: (a: XY, b: XY) => number,
  but?: number,
): CornerAt | null {
  let best: CornerAt | null = null;
  let least = reach;
  laid.forEach((quad, plane) => {
    if (plane === but) return;
    quad.forEach((each, corner) => {
      const off = far(each, at);
      if (off <= least) {
        least = off;
        best = { plane, corner };
      }
    });
  });
  return best;
}

/** The place on the line from `a` to `b` nearest to `at`, by `far`. */
function onLine(a: XY, b: XY, at: XY, far: (a: XY, b: XY) => number): XY {
  // Places along it, and then between the two nearest.
  let [from, to] = [0, 1];
  const place = (t: number) => ({
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
  });
  for (let k = 0; k < 24; k++) {
    const [c, d] = [from + (to - from) / 3, to - (to - from) / 3];
    if (far(place(c), at) < far(place(d), at)) to = d;
    else from = c;
  }
  return place((from + to) / 2);
}

/**
 * A plane drawn from one corner to the one across. Its left or right side
 * near the facing side of another (within `reach`, by `far`, one after the
 * other in height), that is its own: the two walls meet there.
 */
export function drawnPlane(
  laid: readonly Quad[],
  from: XY,
  to: XY,
  reach: number,
  far: (a: XY, b: XY) => number,
): Quad {
  const left = Math.min(from.x, to.x);
  const right = Math.max(from.x, to.x);
  const top = Math.min(from.y, to.y);
  const low = Math.max(from.y, to.y);
  const quad = [
    { x: left, y: top },
    { x: right, y: top },
    { x: right, y: low },
    { x: left, y: low },
  ];
  /** Its left side on another's right one, or its right on another's left. */
  const sides = [
    { own: [0, 3], other: [1, 2] },
    { own: [1, 2], other: [0, 3] },
  ] as const;
  for (const { own, other } of sides) {
    let least = reach;
    let meets: Quad | null = null;
    for (const beside of laid) {
      const [a, b] = [beside[other[0]], beside[other[1]]];
      const middle = {
        x: quad[own[0]].x,
        y: Math.min(b.y, Math.max(a.y, (top + low) / 2)),
      };
      // Above or below it, they don't face each other.
      if (low <= a.y || top >= b.y) continue;
      const off = far(onLine(a, b, middle, far), middle);
      if (off <= least) {
        least = off;
        meets = beside;
      }
    }
    if (!meets) continue;
    quad[own[0]] = meets[other[0]];
    quad[own[1]] = meets[other[1]];
  }
  return quad;
}
