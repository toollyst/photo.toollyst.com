import type { PathXY } from './vector-path';

/*
 * Illustrator's Shaper tool: a rough drawing recognized as the shape it
 * means, drawn true. A line close to straight is a line (level, upright
 * or at 45° when it nearly is); a closed drawing is a rectangle, an
 * ellipse, a triangle or a regular polygon, by how much of its smallest
 * box it fills and how many corners it has; a nearly square one is a
 * square or a circle, one nearly level is level. Plain math, in whatever
 * units the points are.
 */

export type ShaperShape =
  | { kind: 'line'; from: PathXY; to: PathXY }
  | {
      kind: 'rect' | 'ellipse' | 'polygon';
      /** Its middle, its size before turning, and its turn (degrees clockwise). */
      cx: number;
      cy: number;
      width: number;
      height: number;
      rotation: number;
      /** A polygon's sides. */
      sides?: number;
    }
  | { kind: 'triangle'; points: [PathXY, PathXY, PathXY] };

/** Within this many degrees of level, upright or 45°, it is. */
const SNAP = 6;
/** Sides within a tenth of each other: a square, a circle. */
const EVEN = 0.1;

const cross = (o: PathXY, a: PathXY, b: PathXY) =>
  (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);

/** The convex hull, counterclockwise as the math has it (Andrew's chain). */
function hullOf(points: readonly PathXY[]): PathXY[] {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  if (sorted.length < 3) return sorted;
  const lower: PathXY[] = [];
  for (const p of sorted) {
    while (
      lower.length >= 2 &&
      cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0
    ) {
      lower.pop();
    }
    lower.push(p);
  }
  const upper: PathXY[] = [];
  for (const p of [...sorted].reverse()) {
    while (
      upper.length >= 2 &&
      cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0
    ) {
      upper.pop();
    }
    upper.push(p);
  }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}

const areaOf = (ring: readonly PathXY[]) =>
  Math.abs(
    ring.reduce((sum, a, i) => {
      const b = ring[(i + 1) % ring.length];
      return sum + a.x * b.y - b.x * a.y;
    }, 0) / 2,
  );

/** How far `p` is from the line through `a` and `b`. */
function offLine(p: PathXY, a: PathXY, b: PathXY): number {
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  if (length < 1e-12) return Math.hypot(p.x - a.x, p.y - a.y);
  return Math.abs(cross(a, b, p)) / length;
}

/** An open run of points kept within `tolerance` (Douglas–Peucker). */
function simplified(points: readonly PathXY[], tolerance: number): PathXY[] {
  if (points.length < 3) return [...points];
  let far = 0;
  let index = 0;
  const [first, last] = [points[0], points[points.length - 1]];
  for (let i = 1; i < points.length - 1; i++) {
    const d = offLine(points[i], first, last);
    if (d > far) [far, index] = [d, i];
  }
  if (far <= tolerance) return [first, last];
  return [
    ...simplified(points.slice(0, index + 1), tolerance).slice(0, -1),
    ...simplified(points.slice(index), tolerance),
  ];
}

/** A closed ring's corners within `tolerance`, from its farthest pair. */
function corners(ring: readonly PathXY[], tolerance: number): PathXY[] {
  let [a, b, far] = [0, 0, -1];
  ring.forEach((p, i) => {
    ring.forEach((q, j) => {
      const d = Math.hypot(p.x - q.x, p.y - q.y);
      if (d > far) [a, b, far] = [i, j, d];
    });
  });
  const [i, j] = a < b ? [a, b] : [b, a];
  const one = simplified(ring.slice(i, j + 1), tolerance);
  const other = simplified(
    [...ring.slice(j), ...ring.slice(0, i + 1)],
    tolerance,
  );
  return [...one.slice(0, -1), ...other.slice(0, -1)];
}

/** Turns under this are no corner: points on a side. */
const CORNER_TURN = (25 * Math.PI) / 180;

/** A ring with the points it hardly turns at left out, the gentlest first. */
function sharpCorners(ring: readonly PathXY[]): PathXY[] {
  const kept = [...ring];
  const turnAt = (i: number) => {
    const a = kept[(i - 1 + kept.length) % kept.length];
    const b = kept[i];
    const c = kept[(i + 1) % kept.length];
    const into = Math.atan2(b.y - a.y, b.x - a.x);
    const out = Math.atan2(c.y - b.y, c.x - b.x);
    return Math.abs(Math.atan2(Math.sin(out - into), Math.cos(out - into)));
  };
  while (kept.length > 3) {
    let gentlest = 0;
    let least = Number.POSITIVE_INFINITY;
    kept.forEach((_, i) => {
      const turn = turnAt(i);
      if (turn < least) [least, gentlest] = [turn, i];
    });
    if (least >= CORNER_TURN) break;
    kept.splice(gentlest, 1);
  }
  return kept;
}

/** The smallest box around a convex ring: its turn (radians), sides and middle. */
function smallestBox(hull: readonly PathXY[]) {
  let best = {
    area: Number.POSITIVE_INFINITY,
    angle: 0,
    width: 0,
    height: 0,
    cx: 0,
    cy: 0,
  };
  hull.forEach((a, i) => {
    const b = hull[(i + 1) % hull.length];
    const angle = Math.atan2(b.y - a.y, b.x - a.x);
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    let [minU, maxU, minV, maxV] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const p of hull) {
      const u = p.x * cos + p.y * sin;
      const v = -p.x * sin + p.y * cos;
      [minU, maxU] = [Math.min(minU, u), Math.max(maxU, u)];
      [minV, maxV] = [Math.min(minV, v), Math.max(maxV, v)];
    }
    const area = (maxU - minU) * (maxV - minV);
    if (area < best.area) {
      const [u, v] = [(minU + maxU) / 2, (minV + maxV) / 2];
      best = {
        area,
        angle,
        width: maxU - minU,
        height: maxV - minV,
        cx: u * cos - v * sin,
        cy: u * sin + v * cos,
      };
    }
  });
  return best;
}

/**
 * A box turned `degrees` (its width along that way) as the nearest turn
 * within 45° of level, its sides swapped when a quarter turn is taken off;
 * level when within the snap.
 */
function levelled(degrees: number, width: number, height: number) {
  const quarters = Math.round(degrees / 90);
  const turn = degrees - quarters * 90;
  const [w, h] = quarters % 2 ? [height, width] : [width, height];
  return {
    rotation: Math.abs(turn) < SNAP ? 0 : Math.round(turn * 10) / 10,
    width: w,
    height: h,
  };
}

/**
 * What a drawing means: its points in the order drawn. Null when it is too
 * small or open and not straight.
 */
export function recognizeShape(points: readonly PathXY[]): ShaperShape | null {
  if (points.length < 2) return null;
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const size = Math.hypot(
    Math.max(...xs) - Math.min(...xs),
    Math.max(...ys) - Math.min(...ys),
  );
  if (!(size > 0)) return null;
  const [first, last] = [points[0], points[points.length - 1]];
  const span = Math.hypot(last.x - first.x, last.y - first.y);
  const closed = points.length > 3 && span < size * 0.3;
  if (!closed) {
    const straight = points.every(
      (p) => offLine(p, first, last) <= Math.max(span * 0.12, 1e-9),
    );
    if (!straight || span < size * 0.5) return null;
    // Level, upright or at 45° when it nearly is: about its middle.
    const angle =
      (Math.atan2(last.y - first.y, last.x - first.x) * 180) / Math.PI;
    const snapped = Math.round(angle / 45) * 45;
    if (Math.abs(angle - snapped) >= SNAP)
      return { kind: 'line', from: first, to: last };
    const rad = (snapped * Math.PI) / 180;
    const mid = { x: (first.x + last.x) / 2, y: (first.y + last.y) / 2 };
    const half = {
      x: (Math.cos(rad) * span) / 2,
      y: (Math.sin(rad) * span) / 2,
    };
    return {
      kind: 'line',
      from: { x: mid.x - half.x, y: mid.y - half.y },
      to: { x: mid.x + half.x, y: mid.y + half.y },
    };
  }
  const hull = hullOf(points);
  if (hull.length < 3) return null;
  const box = smallestBox(hull);
  if (!(box.area > 0)) return null;
  const fills = areaOf(hull) / box.area;
  const found = sharpCorners(corners(hull, size * 0.02));
  const even =
    Math.abs(box.width - box.height) <= EVEN * Math.max(box.width, box.height);
  if (found.length === 3 || fills < 0.62) {
    const three =
      found.length === 3
        ? found
        : largestTriangle(found.length >= 3 ? found : hull);
    return { kind: 'triangle', points: three as [PathXY, PathXY, PathXY] };
  }
  const level = levelled((box.angle * 180) / Math.PI, box.width, box.height);
  const side = (level.width + level.height) / 2;
  const sized = even
    ? { width: side, height: side, rotation: level.rotation }
    : level;
  if (fills > 0.86 || (found.length === 4 && fills > 0.8)) {
    return { kind: 'rect', cx: box.cx, cy: box.cy, ...sized };
  }
  if (
    found.length >= 5 &&
    found.length <= 6 &&
    regular(found) &&
    // Its sides straight: a circle's points bow off them.
    points.every((p) => toRing(p, found) <= size * 0.03)
  ) {
    // Its first corner on top, as a polygon layer draws it.
    const cx = found.reduce((sum, p) => sum + p.x, 0) / found.length;
    const cy = found.reduce((sum, p) => sum + p.y, 0) / found.length;
    const radius =
      found.reduce((sum, p) => sum + Math.hypot(p.x - cx, p.y - cy), 0) /
      found.length;
    const step = 360 / found.length;
    const top =
      (Math.atan2(found[0].y - cy, found[0].x - cx) * 180) / Math.PI + 90;
    let rotation = ((top % step) + step) % step;
    if (rotation > step / 2) rotation -= step;
    if (Math.abs(rotation) < SNAP) rotation = 0;
    return {
      kind: 'polygon',
      cx,
      cy,
      width: radius * 2,
      height: radius * 2,
      rotation: Math.round(rotation * 10) / 10,
      sides: found.length,
    };
  }
  return {
    kind: 'ellipse',
    cx: box.cx,
    cy: box.cy,
    ...sized,
    // A circle has no turn.
    rotation: even ? 0 : sized.rotation,
  };
}

/** How far `p` is from the nearest side of a closed ring. */
function toRing(p: PathXY, ring: readonly PathXY[]): number {
  let near = Number.POSITIVE_INFINITY;
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const length = dx * dx + dy * dy;
    const t =
      length > 0
        ? Math.max(
            0,
            Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / length),
          )
        : 0;
    near = Math.min(
      near,
      Math.hypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t)),
    );
  });
  return near;
}

/** Sides and corners about alike. */
function regular(ring: readonly PathXY[]): boolean {
  const sides = ring.map((p, i) => {
    const q = ring[(i + 1) % ring.length];
    return Math.hypot(q.x - p.x, q.y - p.y);
  });
  const mean = sides.reduce((sum, s) => sum + s, 0) / sides.length;
  return sides.every((s) => Math.abs(s - mean) <= mean * 0.3);
}

/** The largest triangle on a ring's points. */
function largestTriangle(ring: readonly PathXY[]): PathXY[] {
  let best: PathXY[] = ring.slice(0, 3);
  let most = -1;
  const n = Math.min(ring.length, 60);
  const step = ring.length / n;
  const at = (k: number) => ring[Math.floor(k * step)];
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      for (let k = j + 1; k < n; k++) {
        const area = Math.abs(cross(at(i), at(j), at(k)));
        if (area > most) [most, best] = [area, [at(i), at(j), at(k)]];
      }
    }
  }
  return best;
}
