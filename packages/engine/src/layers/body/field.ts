import type { Steps } from '../../selection/edging/plane';
import { type LiquifyField, smoothField } from '../../warp/field';
import { type FieldOnBox, type Moves, onBoxSteps } from '../../warp/on-box';
import { bodyJoints, type JOINTS, type Point } from './points';

/*
 * Reshaping a body is liquify worked out from its joints, as a face is from
 * its points: the shoulders, waist and hips narrow or widen across the
 * body's own axis, arms and thighs toward their bones, and longer legs
 * stretch everything from the hips down. Each part fades out a little past
 * its edge, so the background bends gently rather than the body tearing.
 * Lengths come from the joints, so a preview and the full-size result bend
 * the same (the field is liquify's, on its grid).
 */

/** Each setting −100–100; 0 leaves that part as it is. */
export type BodyShape = {
  shoulders: number;
  arms: number;
  waist: number;
  hips: number;
  thighs: number;
  legs: number;
};

/** The most each setting changes its part at ±100, as a share of its size. */
const MOST = {
  shoulders: 0.12,
  arms: 0.25,
  waist: 0.2,
  hips: 0.15,
  thighs: 0.2,
  legs: 0.12,
};

type Vec = Point;
const sub = (a: Vec, b: Vec): Vec => ({ x: a.x - b.x, y: a.y - b.y });
const dot = (a: Vec, b: Vec) => a.x * b.x + a.y * b.y;
const mid = (a: Vec, b: Vec): Vec => ({
  x: (a.x + b.x) / 2,
  y: (a.y + b.y) / 2,
});
const smoothstep = (from: number, to: number, n: number) => {
  const t = Math.min(1, Math.max(0, (n - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/**
 * A part narrowed or widened across `u` by `scale` about its middle line
 * through `center`: `half` its half width, `length` its half length along
 * `v`. It fades out past its edge (to `half` × OUTER) and toward its ends.
 */
type Band = {
  center: Vec;
  u: Vec;
  v: Vec;
  scale: number;
  half: number;
  length: number;
};

/** How far past a part's edge its change reaches, in its half widths. */
const OUTER = 2.2;

function bandAt(band: Band, q: Vec, out: Vec) {
  const d = sub(q, band.center);
  const along = Math.abs(dot(d, band.v)) / band.length;
  if (along >= 1) return;
  const x = dot(d, band.u);
  const across = Math.abs(x) / band.half;
  if (across >= OUTER) return;
  const k =
    (1 / band.scale - 1) *
    (1 - smoothstep(1, OUTER, across)) *
    (1 - smoothstep(0.6, 1, along));
  out.x += band.u.x * x * k;
  out.y += band.u.y * x * k;
}

/** A band along a bone from `a` to `b`. */
function boneBand(a: Vec, b: Vec, half: number, scale: number): Band | null {
  const d = sub(b, a);
  const length = Math.hypot(d.x, d.y);
  if (length < 1) return null;
  const v = { x: d.x / length, y: d.y / length };
  return {
    center: mid(a, b),
    u: { x: v.y, y: -v.x },
    v,
    scale,
    half,
    length: length * 0.6,
  };
}

/** A body by its joints: its own axes, `v` down it, and half as wide as its shoulders and hips are. */
export type BodyMeasures = {
  joints: Record<keyof typeof JOINTS, Point>;
  shoulders: Vec;
  hips: Vec;
  ankles: Vec;
  u: Vec;
  v: Vec;
  /** From the shoulders to the hips, and from those to the ankles. */
  length: number;
  legs: number;
  shoulderHalf: number;
  hipHalf: number;
};

/** Measures a body on an image of `width` × `height`; null when there is none. */
export function measureBody(
  points: readonly number[],
  width: number,
  height: number,
): BodyMeasures | null {
  const joints = bodyJoints(points, width, height);
  if (!joints) return null;
  const j = joints;
  const shoulders = mid(j.leftShoulder, j.rightShoulder);
  const hips = mid(j.leftHip, j.rightHip);
  const ankles = mid(j.leftAnkle, j.rightAnkle);
  const torso = sub(hips, shoulders);
  const length = Math.hypot(torso.x, torso.y);
  if (length < 2) return null;
  const v = { x: torso.x / length, y: torso.y / length };
  const u = { x: v.y, y: -v.x };
  const across = (a: Vec, b: Vec) => Math.abs(dot(sub(a, b), u)) / 2;
  return {
    joints,
    shoulders,
    hips,
    ankles,
    u,
    v,
    length,
    legs: dot(sub(ankles, hips), v),
    shoulderHalf: across(j.rightShoulder, j.leftShoulder) || length / 4,
    hipHalf: across(j.rightHip, j.leftHip) || length / 6,
  };
}

/** Both arms: their bones, half as wide as they are, and the trunk they hang beside. */
type Arms = {
  bones: readonly (readonly [Vec, Vec])[];
  wide: number;
  middle: Vec;
  u: Vec;
  /** Half as wide as the trunk is. */
  half: number;
};

/**
 * How much of `far`, that the trunk moves a place by, it may: no farther
 * than there is room to an arm that hangs beside it, which stays where it
 * is. One laid over it goes along.
 */
function roomBy({ bones, wide, middle, u, half }: Arms, q: Vec, far: number) {
  let by = 1;
  for (const [a, b] of bones) {
    const d = sub(b, a);
    const t = Math.min(1, Math.max(0, dot(sub(q, a), d) / (dot(d, d) || 1)));
    const at = { x: a.x + d.x * t, y: a.y + d.y * t };
    const beside = smoothstep(0.7, 1, Math.abs(dot(sub(at, middle), u)) / half);
    if (!beside) continue;
    const room = Math.max(0, Math.hypot(q.x - at.x, q.y - at.y) - wide);
    // As far as there is room, a little less: nothing folds over.
    const share = room / (1.2 * far);
    const least = share / (1 + share ** 6) ** (1 / 6);
    by = Math.min(by, 1 + (least - 1) * beside);
  }
  return by;
}

/** Everything the settings do to one body. */
type Plan = {
  bands: Band[];
  /** What moves as far as the arms beside it. */
  trunk: Band[];
  arms: Arms;
  /** Longer legs: from `from` along `v`, `length` stretched by `scale`. */
  legs: { from: Vec; v: Vec; length: number; scale: number } | null;
  /** The part of the picture it can change, px. */
  bounds: { left: number; top: number; right: number; bottom: number };
};

function planOf(
  points: readonly number[],
  shape: BodyShape,
  width: number,
  height: number,
): Plan | null {
  const body = measureBody(points, width, height);
  if (!body) return null;
  const { joints: j, shoulders, hips, u, v, length } = body;
  const { shoulderHalf, hipHalf, legs: legLength } = body;
  const scaleOf = (key: keyof BodyShape) => 1 + MOST[key] * (shape[key] / 100);
  const along = (from: Vec, t: number) => ({
    x: from.x + v.x * t,
    y: from.y + v.y * t,
  });
  const bands: Band[] = [];
  /** The waist and the hips: what they move stops at the arms beside them. */
  const trunk: Band[] = [];
  const arms: Arms = {
    bones: [
      [j.leftShoulder, j.leftElbow],
      [j.leftElbow, j.leftWrist],
      [j.rightShoulder, j.rightElbow],
      [j.rightElbow, j.rightWrist],
    ],
    wide: shoulderHalf * 0.3,
    middle: hips,
    u,
    half: hipHalf * 1.6,
  };
  const torsoBand = (
    key: keyof BodyShape,
    center: Vec,
    half: number,
    reach: number,
    to = bands,
  ) => {
    if (!shape[key]) return;
    const scale = scaleOf(key);
    to.push({ center, u, v, scale, half, length: reach });
  };
  torsoBand(
    'shoulders',
    along(shoulders, 0.1 * length),
    shoulderHalf * 1.15,
    0.3 * length,
  );
  torsoBand(
    'waist',
    along(shoulders, 0.75 * length),
    hipHalf * 1.6,
    0.25 * length,
    trunk,
  );
  torsoBand(
    'hips',
    along(hips, 0.08 * length),
    hipHalf * 2,
    0.25 * length,
    trunk,
  );
  if (shape.arms) {
    const half = shoulderHalf * 0.28;
    for (const [a, b] of arms.bones) {
      const band = boneBand(a, b, half, scaleOf('arms'));
      if (band) bands.push(band);
    }
  }
  if (shape.thighs) {
    for (const [a, b, half] of [
      [j.leftHip, j.leftKnee, hipHalf * 0.85],
      [j.leftKnee, j.leftAnkle, hipHalf * 0.6],
      [j.rightHip, j.rightKnee, hipHalf * 0.85],
      [j.rightKnee, j.rightAnkle, hipHalf * 0.6],
    ] as const) {
      const band = boneBand(a, b, half, scaleOf('thighs'));
      if (band) bands.push(band);
    }
  }
  const legs =
    shape.legs && legLength > 1
      ? { from: hips, v, length: legLength, scale: scaleOf('legs') }
      : null;
  if (!bands.length && !trunk.length && !legs) return null;
  let left = Number.POSITIVE_INFINITY;
  let top = Number.POSITIVE_INFINITY;
  let right = Number.NEGATIVE_INFINITY;
  let bottom = Number.NEGATIVE_INFINITY;
  for (const band of [...bands, ...trunk]) {
    const r = Math.hypot(band.half * OUTER, band.length);
    left = Math.min(left, band.center.x - r);
    right = Math.max(right, band.center.x + r);
    top = Math.min(top, band.center.y - r);
    bottom = Math.max(bottom, band.center.y + r);
  }
  // Longer legs move everything below the hips, the whole width.
  const bounds = legs
    ? {
        left: 0,
        top: Math.min(top, hips.y - 2 * length),
        right: width,
        bottom: height,
      }
    : { left, top, right, bottom };
  return { bands, trunk, arms, legs, bounds };
}

function legsAt(legs: NonNullable<Plan['legs']>, q: Vec, out: Vec) {
  const t = dot(sub(q, legs.from), legs.v);
  if (t <= 0) return;
  const stretched = legs.length * legs.scale;
  const from = t <= stretched ? t / legs.scale : t - (stretched - legs.length);
  out.x += legs.v.x * (from - t);
  out.y += legs.v.y * (from - t);
}

function displacementAt(plan: Plan, q: Vec): Vec {
  const out = { x: 0, y: 0 };
  for (const band of plan.trunk) bandAt(band, q, out);
  const far = Math.hypot(out.x, out.y);
  if (far > 0) {
    const by = roomBy(plan.arms, q, far);
    out.x *= by;
    out.y *= by;
  }
  for (const band of plan.bands) bandAt(band, q, out);
  if (plan.legs) legsAt(plan.legs, q, out);
  return out;
}

/** True when every setting is 0. */
export const isPlainBody = (shape: BodyShape) =>
  Object.values(shape).every((n) => !n);

/**
 * The field the body's settings make on an image of `width` × `height`
 * (any scale: the points are 0–1 of the image). Null when nothing moves, or
 * the body has no points.
 */
export function bodyField(
  points: readonly number[],
  shape: BodyShape,
  width: number,
  height: number,
): LiquifyField | null {
  if (isPlainBody(shape)) return null;
  const plan = planOf(points, shape, width, height);
  if (!plan) return null;
  return smoothField(width, height, plan.bounds, (q) =>
    displacementAt(plan, q),
  );
}

/** What the settings move of the picture; null when nothing does. */
export function bodyMoves(
  points: readonly number[],
  shape: BodyShape,
  width: number,
  height: number,
): Moves | null {
  const plan = isPlainBody(shape) ? null : planOf(points, shape, width, height);
  return (
    plan && {
      round: plan.bounds,
      shows: (q) => {
        const by = displacementAt(plan, q);
        return { x: q.x + by.x, y: q.y + by.y };
      },
    }
  );
}

/** Where a place of the picture goes by the settings. */
export function bodyGoes(moves: Moves | null, p: Vec): Vec {
  if (!moves) return p;
  let q = p;
  for (let i = 0; i < 24; i++) {
    const from = moves.shows(q);
    const [dx, dy] = [p.x - from.x, p.y - from.y];
    if (Math.abs(dx) + Math.abs(dy) < 0.02) break;
    q = { x: q.x + dx, y: q.y + dy };
  }
  return q;
}

/** What of a body moves them alone, and what (longer legs) all that is beside them too, one after the other. */
export const ownShape = (shape: BodyShape): BodyShape => ({
  ...shape,
  legs: 0,
});
export const allShape = ({ legs }: BodyShape): BodyShape => ({
  shoulders: 0,
  arms: 0,
  waist: 0,
  hips: 0,
  thighs: 0,
  legs,
});

/** The field the settings make over the part of the image that moves alone. */
export function* bodyBendSteps(
  points: readonly number[],
  shape: BodyShape,
  width: number,
  height: number,
  side?: number,
): Steps<FieldOnBox | null> {
  const moves = bodyMoves(points, shape, width, height);
  return moves && (yield* onBoxSteps(moves, width, height, side));
}

/**
 * How far the settings move a spot of the picture (0–1 of it), in px of an
 * image of `width` × `height`: what reads there now is from that far off.
 */
export function bodyMoveAt(
  points: readonly number[],
  shape: BodyShape,
  width: number,
  height: number,
  at: Vec,
): Vec {
  const plan = isPlainBody(shape) ? null : planOf(points, shape, width, height);
  return plan
    ? displacementAt(plan, { x: at.x * width, y: at.y * height })
    : { x: 0, y: 0 };
}
