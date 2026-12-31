import { type Cubic, cubicAt, segmentCount, segmentOf } from './path-edit';
import type { PathData, PathPoint, PathXY, Subpath } from './vector-path';

/*
 * Illustrator's Liquify tools on a path's points: Warp pushes what the
 * brush passes over along with it, Twirl turns it round the brush, Pucker
 * draws it in, Bloat pushes it out, Scallop and Crystallize add curved
 * scallops in or sharp spikes out, Wrinkle crumples it. The parts of the
 * path the brush reaches are first made of fine points (`detail`), as
 * Illustrator adds points, and the rest keep their curves. Pure, in
 * whatever units the path and the drag share (the window's pixels).
 */

export const VECTOR_LIQUIFY_TOOLS = [
  'warp',
  'twirl',
  'pucker',
  'bloat',
  'scallop',
  'crystallize',
  'wrinkle',
] as const;

export type VectorLiquifyTool = (typeof VECTOR_LIQUIFY_TOOLS)[number];

export type VectorLiquifyOptions = {
  tool: VectorLiquifyTool;
  /** The brush's radius, in the path's units. */
  radius: number;
  /** 1–100: how strongly each touch moves the points; 50 when none. */
  intensity?: number;
  /** Twirl: −180–180 degrees a touch at full intensity, clockwise when positive; 40 when none. */
  rate?: number;
  /** Scallop, Crystallize, Wrinkle: 0–15, how many scallops, spikes or wrinkles; 1 when none. */
  complexity?: number;
  /** 1–10: how fine the points added where the brush reaches; 2 when none. */
  detail?: number;
  /** Wrinkle: 0–100 % of the brush, how far points move across and up and down; 0 and 100 when none. */
  horizontal?: number;
  vertical?: number;
  /** Wrinkle: the same seed crumples the same way. */
  seed?: number;
};

const EPSILON = 1e-9;

/** Touches a click counts as: a press held a moment. */
const CLICK_TOUCHES = 6;

/** How far `p` is from the drag's polyline, and the nearest point on it. */
function nearestOn(drag: readonly PathXY[], p: PathXY) {
  if (drag.length === 1) {
    return {
      at: drag[0],
      distance: Math.hypot(p.x - drag[0].x, p.y - drag[0].y),
    };
  }
  let best = { at: drag[0], distance: Number.POSITIVE_INFINITY };
  for (let i = 0; i + 1 < drag.length; i++) {
    const a = drag[i];
    const b = drag[i + 1];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const span = dx * dx + dy * dy;
    const t =
      span < EPSILON
        ? 0
        : Math.min(
            1,
            Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / span),
          );
    const at = { x: a.x + t * dx, y: a.y + t * dy };
    const distance = Math.hypot(p.x - at.x, p.y - at.y);
    if (distance < best.distance) best = { at, distance };
  }
  return best;
}

/** The brush's touches along the drag, a quarter of its radius apart. */
function touches(drag: readonly PathXY[], radius: number): PathXY[] {
  if (drag.length === 1) return Array(CLICK_TOUCHES).fill(drag[0]);
  const every = Math.max(radius * 0.25, EPSILON);
  const out: PathXY[] = [drag[0]];
  let carried = 0;
  for (let i = 0; i + 1 < drag.length; i++) {
    const a = drag[i];
    const b = drag[i + 1];
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    let at = every - carried;
    while (at <= length) {
      out.push({
        x: a.x + ((b.x - a.x) * at) / length,
        y: a.y + ((b.y - a.y) * at) / length,
      });
      at += every;
    }
    carried = length - (at - every);
  }
  const last = drag[drag.length - 1];
  const end = out[out.length - 1];
  if (Math.hypot(last.x - end.x, last.y - end.y) > EPSILON) out.push(last);
  return out;
}

/** How much of a move a point `distance` from the brush's middle takes: all in the middle, none at its edge. */
const falloff = (distance: number, radius: number) =>
  distance >= radius ? 0 : (1 - (distance / radius) ** 2) ** 2;

/** A seeded number 0–1 for an integer. */
function hash(n: number, seed: number) {
  let h = (n * 374761393 + seed * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Smooth seeded noise along `u`, −1–1. */
function noise(u: number, seed: number) {
  const i = Math.floor(u);
  const f = u - i;
  const s = f * f * (3 - 2 * f);
  return (hash(i, seed) * (1 - s) + hash(i + 1, seed) * s) * 2 - 1;
}

/** A point that may carry handles, moved with them. */
type Moving = PathPoint & { fine: boolean };

const moveBy = (point: Moving, dx: number, dy: number): Moving => ({
  ...point,
  x: point.x + dx,
  y: point.y + dy,
  ...(point.in ? { in: { x: point.in.x + dx, y: point.in.y + dy } } : {}),
  ...(point.out ? { out: { x: point.out.x + dx, y: point.out.y + dy } } : {}),
});

const cubicLength = (curve: Cubic) => {
  let length = 0;
  let last = curve[0];
  for (let i = 1; i <= 16; i++) {
    const at = cubicAt(curve, i / 16);
    length += Math.hypot(at.x - last.x, at.y - last.y);
    last = at;
  }
  return length;
};

/**
 * The subpath with the segments the brush reaches (within `reach` of the
 * drag) made of points `step` apart, straight between; the others as
 * they were. Null when the brush reaches none.
 */
function refined(
  subpath: Subpath,
  drag: readonly PathXY[],
  reach: number,
  step: number,
): Moving[] | null {
  const count = segmentCount(subpath);
  const near: boolean[] = [];
  let any = false;
  for (let i = 0; i < count; i++) {
    const curve = segmentOf(subpath, i) as Cubic;
    let hit = false;
    for (let k = 0; k <= 16 && !hit; k++) {
      hit = nearestOn(drag, cubicAt(curve, k / 16)).distance <= reach;
    }
    near.push(hit);
    any ||= hit;
  }
  if (!any) return null;
  const { points, closed } = subpath;
  const out: Moving[] = points.map((point, i) => {
    const before = closed || i > 0 ? near[(i - 1 + count) % count] : false;
    const after = i < count ? near[i] : false;
    const { in: handleIn, out: handleOut, ...at } = point;
    return {
      ...at,
      ...(handleIn && !before ? { in: handleIn } : {}),
      ...(handleOut && !after ? { out: handleOut } : {}),
      fine: false,
    };
  });
  // The points between, on the segments reached.
  const result: Moving[] = [];
  for (let i = 0; i < points.length; i++) {
    result.push(out[i]);
    if (i >= count || !near[i]) continue;
    const curve = segmentOf(subpath, i) as Cubic;
    const pieces = Math.min(
      400,
      Math.max(1, Math.ceil(cubicLength(curve) / step)),
    );
    for (let k = 1; k < pieces; k++) {
      result.push({ ...cubicAt(curve, k / pieces), fine: true });
    }
  }
  return result;
}

/** Drops the fine points that lie within `tolerance` of the line between their neighbors (Douglas–Peucker on each run). */
function thinned(
  points: Moving[],
  closed: boolean,
  tolerance: number,
): Moving[] {
  const keep = points.map((point) => !point.fine);
  const runs: [number, number][] = [];
  const n = points.length;
  for (let i = 0; i < n; i++) {
    if (points[i].fine) continue;
    // From each kept point to the next kept one.
    let j = i + 1;
    while (j < n && points[j].fine) j++;
    if (j === n && !closed) break;
    if (j - i > 1) runs.push([i, j]);
  }
  const at = (k: number) => points[k % n];
  const off = (p: PathXY, a: PathXY, b: PathXY) => {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const span = dx * dx + dy * dy;
    const t =
      span < EPSILON
        ? 0
        : Math.min(
            1,
            Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / span),
          );
    return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
  };
  while (runs.length) {
    const [from, to] = runs.pop() as [number, number];
    let most = 0;
    let index = -1;
    for (let k = from + 1; k < to; k++) {
      const d = off(at(k), at(from), at(to));
      if (d > most) {
        most = d;
        index = k;
      }
    }
    if (index >= 0 && most > tolerance) {
      keep[index % n] = true;
      runs.push([from, index], [index, to]);
    }
  }
  return points.filter((_, k) => keep[k]);
}

/**
 * The path moved by a drag of a Liquify tool (`drag` its points, in the
 * path's units). Null when the brush reaches no part of it.
 */
export function liquifyPathAlong(
  path: PathData,
  drag: readonly PathXY[],
  options: VectorLiquifyOptions,
): PathData | null {
  if (!drag.length || !(options.radius > 0)) return null;
  const radius = options.radius;
  const strength = Math.max(1, Math.min(100, options.intensity ?? 50)) / 100;
  const detail = Math.max(1, Math.min(10, options.detail ?? 2));
  const complexity = Math.max(0, Math.min(15, options.complexity ?? 1));
  const step = Math.max(radius / (6 * detail), radius / 400);
  const dabs = touches(drag, radius);
  let changed = false;
  const made = path.map((subpath): Subpath => {
    const points = refined(subpath, drag, radius, step);
    if (!points) return subpath;
    changed = true;
    let moving = points;
    const { tool } = options;
    if (tool === 'scallop' || tool === 'crystallize' || tool === 'wrinkle') {
      // Once along the outline: the scallops, spikes or wrinkles lie
      // along it, `complexity` (and one) to the brush's width.
      const period = (2 * radius) / (complexity + 1);
      const seed = options.seed ?? 1;
      const across = (options.horizontal ?? 0) / 100;
      const upDown = (options.vertical ?? 100) / 100;
      let along = 0;
      moving = moving.map((point, i) => {
        if (i > 0) {
          along += Math.hypot(
            point.x - moving[i - 1].x,
            point.y - moving[i - 1].y,
          );
        }
        const { at, distance } = nearestOn(drag, point);
        const w = falloff(distance, radius);
        if (!w) return point;
        const u = along / period;
        if (tool === 'wrinkle') {
          const size = radius * 0.4 * strength * w;
          return moveBy(
            point,
            noise(u * 2, seed) * across * size,
            noise(u * 2, seed + 7919) * upDown * size,
          );
        }
        const toward =
          distance > EPSILON
            ? { x: (at.x - point.x) / distance, y: (at.y - point.y) / distance }
            : { x: 0, y: 0 };
        const phase = u - Math.floor(u);
        const bump =
          tool === 'scallop'
            ? 0.5 - 0.5 * Math.cos(2 * Math.PI * phase)
            : (1 - Math.abs(2 * phase - 1)) ** 3;
        const sign = tool === 'scallop' ? 1 : -1;
        const size = sign * radius * 0.5 * strength * w * bump;
        return moveBy(point, toward.x * size, toward.y * size);
      });
    } else {
      for (let k = 0; k < dabs.length; k++) {
        const c = dabs[k];
        const last = dabs[k - 1];
        if (tool === 'warp' && !last) continue;
        moving = moving.map((point) => {
          const dx = point.x - c.x;
          const dy = point.y - c.y;
          const d = Math.hypot(dx, dy);
          const w = falloff(d, radius) * strength;
          if (!w) return point;
          if (tool === 'warp') {
            return moveBy(point, (c.x - last.x) * w, (c.y - last.y) * w);
          }
          if (tool === 'twirl') {
            const turn = (((options.rate ?? 40) * Math.PI) / 180) * w * 0.25;
            const cos = Math.cos(turn);
            const sin = Math.sin(turn);
            return moveBy(
              point,
              c.x + dx * cos - dy * sin - point.x,
              c.y + dx * sin + dy * cos - point.y,
            );
          }
          // Pucker in toward the middle; Bloat out toward the brush's
          // edge, a share of the way left there each touch.
          const scale =
            tool === 'pucker'
              ? -0.15 * w
              : d > EPSILON
                ? (radius / d - 1) * 0.3 * (1 - (d / radius) ** 2) * strength
                : 0;
          return moveBy(point, dx * scale, dy * scale);
        });
      }
    }
    const kept = thinned(
      moving,
      subpath.closed,
      Math.max(radius / 400, step / 8),
    );
    return {
      closed: subpath.closed,
      points: kept.map(({ fine: _fine, ...point }) => point),
    };
  });
  return changed ? made : null;
}
