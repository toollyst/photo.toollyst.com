import { type Polyline, polylineOf } from '../path/path-walk';
import { sidesOf, type WidthShare } from '../path/variable-stroke';
import type { PathData, PathXY, Subpath } from '../path/vector-path';

/*
 * Illustrator's gradient on a stroke: within it (the gradient across the
 * object, showing through the stroke), along it (its start where each part
 * of the line starts, its end where it ends) or across it (its start on one
 * edge, its end on the other). Along and across are drawn as bands of one
 * color each: filled pieces (nonzero) as the width profile's stroke is
 * (`variable-stroke.ts`), each band's pieces kept apart with its place
 * along the gradient, so a canvas, SVG and PDF draw the same bands. Plain
 * math, in pixels.
 */

export const STROKE_GRADIENTS = ['none', 'within', 'along', 'across'] as const;
export type StrokeGradient = (typeof STROKE_GRADIENTS)[number];

/** One band: its pieces and its place (0–1) along the gradient. */
export type StrokeBand = { path: PathData; at: number };

/** Bands along a part of the line, and across it. */
const ALONG_BANDS = 128;
const ACROSS_BANDS = 24;

const EPSILON = 1e-6;
/** A turn under half a degree needs no wedge: the pieces meet. */
const MIN_TURN = Math.PI / 360;
/** Rounded parts are steps of at most 15°. */
const ARC_STEP = Math.PI / 12;
/** Points at most this far apart where the width changes. */
const STEP = 2;

const area = (points: readonly PathXY[]) => {
  let twice = 0;
  points.forEach((a, i) => {
    const b = points[(i + 1) % points.length];
    twice += a.x * b.y - b.x * a.y;
  });
  return twice / 2;
};

/** A closed piece wound the one way, or null when it has no area. */
function piece(points: PathXY[]): Subpath | null {
  const size = area(points);
  if (Math.abs(size) < EPSILON) return null;
  return { closed: true, points: size > 0 ? points : [...points].reverse() };
}

function densified({ xs, ys, sums, closed }: Polyline): Polyline {
  const out: Polyline = { xs: [xs[0]], ys: [ys[0]], sums: [0], closed };
  for (let i = 1; i < xs.length; i++) {
    const span = sums[i] - sums[i - 1];
    const parts = Math.max(1, Math.ceil(span / STEP));
    for (let k = 1; k <= parts; k++) {
      const f = k / parts;
      out.xs.push(xs[i - 1] + (xs[i] - xs[i - 1]) * f);
      out.ys.push(ys[i - 1] + (ys[i] - ys[i - 1]) * f);
      out.sums.push(sums[i - 1] + span * f);
    }
  }
  return out;
}

/** The part of a convex polygon where `lo ≤ (p − origin)·n ≤ hi`. */
function clipStrip(
  points: readonly PathXY[],
  origin: PathXY,
  n: PathXY,
  lo: number,
  hi: number,
): PathXY[] {
  const across = (p: PathXY) => (p.x - origin.x) * n.x + (p.y - origin.y) * n.y;
  const cut = (input: PathXY[], keep: (d: number) => boolean, at: number) => {
    const out: PathXY[] = [];
    input.forEach((a, i) => {
      const b = input[(i + 1) % input.length];
      const da = across(a);
      const db = across(b);
      if (keep(da)) out.push(a);
      if (keep(da) !== keep(db)) {
        const t = (at - da) / (db - da);
        out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      }
    });
    return out;
  };
  return cut(
    cut([...points], (d) => d >= lo, lo),
    (d) => d <= hi,
    hi,
  );
}

/**
 * `path` stroked `width` wide (`share(t)` of it at each place, as a width
 * profile has it), cut into bands of one color: along each part of the
 * line, or across it from one edge (its left, as the line runs) to the
 * other. Open parts end as `cap` has it. Each band across reaches `seam`
 * pixels into the next, so no seam shows between them where they are
 * drawn one over the other (along, each reaches a step on).
 */
export function strokeBands(
  path: PathData,
  width: number,
  mode: 'along' | 'across',
  share: WidthShare = () => 1,
  cap: 'butt' | 'round' | 'square' = 'butt',
  seam = 0,
): StrokeBand[] {
  const count = mode === 'along' ? ALONG_BANDS : ACROSS_BANDS;
  const bands: PathData[] = Array.from({ length: count }, () => []);
  const add = (band: number, points: PathXY[]) => {
    const made = piece(points);
    if (made) bands[Math.max(0, Math.min(count - 1, band))].push(made);
  };
  const bandOf = (t: number) => Math.floor(t * count);
  for (const subpath of path) {
    const line = polylineOf(subpath);
    if (!line) continue;
    const { xs, ys, sums, closed } = densified(line);
    const length = sums[sums.length - 1];
    if (length < EPSILON) continue;
    const ts = sums.map((sum) => sum / length);
    // How far it goes to its one side and to its other, in pixels.
    const [ones, others] = [0, 1].map((side) =>
      ts.map((t) => width * Math.max(0, sidesOf(share(t))[side])),
    );
    const ways = xs.slice(1).map((_, i) => {
      const dx = xs[i + 1] - xs[i];
      const dy = ys[i + 1] - ys[i];
      const size = Math.hypot(dx, dy) || 1;
      return { x: dx / size, y: dy / size };
    });
    // A quarter turn from the way it runs: its left, as it runs on screen.
    const side = ({ x, y }: PathXY) => ({ x: -y, y: x });
    const off = (i: number, n: PathXY, by: number) => ({
      x: xs[i] + n.x * by,
      y: ys[i] + n.y * by,
    });
    // Across: each band from one offset to the other, in pixels, from its
    // other edge to its one, reaching `seam` into the next band.
    const span = (k: number, i: number) => {
      const wide = ones[i] + others[i];
      const edge = (n: number) => (n / count) * wide - others[i];
      return [
        edge(k),
        Math.min(ones[i], edge(k + 1) + (k < count - 1 ? seam : 0)),
      ];
    };
    ways.forEach((w, i) => {
      const n = side(w);
      const thick = ones[i] + others[i] + ones[i + 1] + others[i + 1];
      if (thick < 2 * EPSILON) return;
      if (mode === 'along') {
        // Each step in the band its middle is in, and the one after: its
        // band covers the seam.
        const middle = (ts[i] + ts[i + 1]) / 2;
        const quad = [
          off(i, n, -others[i]),
          off(i + 1, n, -others[i + 1]),
          off(i + 1, n, ones[i + 1]),
          off(i, n, ones[i]),
        ];
        add(bandOf(middle), quad);
        const before = bandOf(ts[i]);
        if (before !== bandOf(middle)) add(before, quad);
        return;
      }
      for (let k = 0; k < count; k++) {
        const [a0, b0] = span(k, i);
        const [a1, b1] = span(k, i + 1);
        add(k, [
          off(i, n, a0),
          off(i + 1, n, a1),
          off(i + 1, n, b1),
          off(i, n, b0),
        ]);
      }
    });
    // Where it turns: the rim around the outside of the corner.
    const turnAt = (i: number, before: PathXY, after: PathXY) => {
      const turn = Math.atan2(
        before.x * after.y - before.y * after.x,
        before.x * after.x + before.y * after.y,
      );
      // Turning one way, the other side is the outside.
      const outside = turn > 0 ? -1 : 1;
      const rim = outside > 0 ? ones[i] : others[i];
      if (Math.abs(turn) < MIN_TURN || rim < EPSILON) return;
      const from = Math.atan2(
        side(before).y * outside,
        side(before).x * outside,
      );
      const steps = Math.max(1, Math.ceil(Math.abs(turn) / ARC_STEP));
      const arc = (radius: number) =>
        Array.from({ length: steps + 1 }, (_, k) => {
          const angle = from + (turn * k) / steps;
          return {
            x: xs[i] + radius * Math.cos(angle),
            y: ys[i] + radius * Math.sin(angle),
          };
        });
      if (mode === 'along') {
        add(bandOf(ts[i] % 1), [{ x: xs[i], y: ys[i] }, ...arc(rim)]);
        return;
      }
      for (let k = 0; k < count; k++) {
        // The band's part on the outside, as radii there.
        const [lo, hi] = span(k, i).map((o) => o * outside);
        const inner = Math.max(0, Math.min(lo, hi));
        const outer = Math.max(lo, hi);
        if (outer <= 0) continue;
        add(
          k,
          inner > 0
            ? [...arc(inner), ...arc(outer).reverse()]
            : [{ x: xs[i], y: ys[i] }, ...arc(outer)],
        );
      }
    };
    for (let i = 1; i < xs.length - 1; i++) turnAt(i, ways[i - 1], ways[i]);
    if (closed) {
      turnAt(xs.length - 1, ways[ways.length - 1], ways[0]);
      continue;
    }
    if (cap === 'butt') continue;
    // Its ends: the cap past each, across as the line runs there.
    const ends: [number, PathXY, PathXY][] = [
      [0, { x: -ways[0].x, y: -ways[0].y }, side(ways[0])],
      [xs.length - 1, ways[ways.length - 1], side(ways[ways.length - 1])],
    ];
    for (const [i, out, n] of ends) {
      const h = (ones[i] + others[i]) / 2;
      if (h < EPSILON) continue;
      // Between its edges.
      const centre = off(i, n, (ones[i] - others[i]) / 2);
      let shape: PathXY[];
      if (cap === 'round') {
        // Half a turn from one edge round past the end to the other.
        const edge = side(out);
        const back = Math.atan2(-edge.y, -edge.x);
        const steps = 12;
        shape = Array.from({ length: steps + 1 }, (_, k) => {
          const angle = back + (Math.PI * k) / steps;
          return {
            x: centre.x + h * Math.cos(angle),
            y: centre.y + h * Math.sin(angle),
          };
        });
      } else {
        shape = [
          off(i, n, -others[i]),
          off(i, n, ones[i]),
          {
            x: centre.x + n.x * h + out.x * h,
            y: centre.y + n.y * h + out.y * h,
          },
          {
            x: centre.x - n.x * h + out.x * h,
            y: centre.y - n.y * h + out.y * h,
          },
        ];
      }
      if (mode === 'along') {
        add(bandOf(ts[i]), shape);
        continue;
      }
      for (let k = 0; k < count; k++) {
        const [lo, hi] = span(k, i);
        const strip = clipStrip(shape, { x: xs[i], y: ys[i] }, n, lo, hi);
        if (strip.length >= 3) add(k, strip);
      }
    }
  }
  return bands.flatMap((path, k) =>
    path.length ? [{ path, at: (k + 0.5) / count }] : [],
  );
}
