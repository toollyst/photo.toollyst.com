// Whether the straight lines around a part of a picture go on through it:
// a rail, a curb, a lane line, a wall's edge. One that comes out of the
// part shifted, goes into it and never comes out, or comes out but is gone
// inside, is what a viewer's eye catches first. Found from the edges just
// around the part (a Hough transform) and followed across it. Pure.

import type { Pixels } from '@photo/engine';

import { blur, lightness, type Mask, ringOf, ringReach } from './scales';

/** The least gradient (lightness a pixel, of a 1 px blur) an edge has. */
const EDGE = 0.02;
/** How far (degrees) an edge's own direction may be from the line's to count for it. */
const TURN = 8;
/** The most a line's two sides are searched apart, in pixels. */
const SHIFT = 6;
/** A side's least share of the ring's reach on the line to count as there. */
const SIDE = 0.4;
/** The least share of the line inside the part that must be an edge for it to go on through. */
const THROUGH = 0.5;

export type LineBreak = {
  /**
   * `shifted`: it comes out of the part off its line; `ends`: it goes in
   * and does not come out where the picture goes on; `missing`: it comes
   * out right but is gone inside.
   */
  kind: 'shifted' | 'ends' | 'missing';
  /** The line's direction in degrees: 0 across, 90 down. */
  angle: number;
  /** Where it goes into the part and where it would come out, 0–1. */
  from: { x: number; y: number };
  to: { x: number; y: number };
  /** `shifted`: by how many pixels, across the line. */
  offset?: number;
};

type Edges = { strength: Float32Array; angle: Float32Array };

/**
 * Each pixel's edge strength and its gradient's direction (0–360°, toward
 * the lighter side): the two edges of a thin line face apart, so each is
 * followed as its own.
 */
function edgesOf(picture: Pixels): Edges {
  const { width, height } = picture;
  const light = blur(lightness(picture), width, height, 1);
  const strength = new Float32Array(width * height);
  const angle = new Float32Array(width * height);
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const p = y * width + x;
      const L = (dx: number, dy: number) => light[p + dy * width + dx];
      const gx =
        (L(1, -1) +
          2 * L(1, 0) +
          L(1, 1) -
          L(-1, -1) -
          2 * L(-1, 0) -
          L(-1, 1)) /
        8;
      const gy =
        (L(-1, 1) +
          2 * L(0, 1) +
          L(1, 1) -
          L(-1, -1) -
          2 * L(0, -1) -
          L(1, -1)) /
        8;
      strength[p] = Math.hypot(gx, gy);
      angle[p] = ((Math.atan2(gy, gx) * 180) / Math.PI + 360) % 360;
    }
  }
  return { strength, angle };
}

/** The turn between two directions, `round` 180 for lines, 360 for edges facing one way. */
const turnBetween = (a: number, b: number, round = 180) => {
  const d = Math.abs(a - b) % round;
  return Math.min(d, round - d);
};

/** The strongest lines (the direction their edges face, 0–360°, and their distance from the corner along it) the ring's edges vote for. */
function linesIn(
  edges: Edges,
  ring: Mask,
  width: number,
  height: number,
  least: number,
): { theta: number; rho: number }[] {
  const diagonal = Math.ceil(Math.hypot(width, height));
  const span = diagonal * 2 + 1;
  const votes = new Float32Array(360 * span);
  for (let p = 0; p < width * height; p++) {
    if (!ring[p] || edges.strength[p] < EDGE) continue;
    const x = p % width;
    const y = (p - x) / width;
    const own = Math.round(edges.angle[p]);
    for (let t = own - 2; t <= own + 2; t++) {
      const theta = (t + 360) % 360;
      const r = (theta * Math.PI) / 180;
      const rho = Math.round(x * Math.cos(r) + y * Math.sin(r)) + diagonal;
      votes[theta * span + rho] += 1;
    }
  }
  const found: { theta: number; rho: number; votes: number }[] = [];
  for (let theta = 0; theta < 360; theta++) {
    for (let rho = 0; rho < span; rho++) {
      const v = votes[theta * span + rho];
      if (v < least) continue;
      let peak = true;
      for (let dt = -3; dt <= 3 && peak; dt++) {
        for (let dr = -5; dr <= 5; dr++) {
          if (!dt && !dr) continue;
          const t = (theta + dt + 360) % 360;
          const r = rho + dr;
          if (r < 0 || r >= span) continue;
          const other = votes[t * span + r];
          // Ties go to the first, so a flat top is one peak.
          if (other > v || (other === v && (dt < 0 || (!dt && dr < 0)))) {
            peak = false;
            break;
          }
        }
      }
      if (peak) found.push({ theta, rho: rho - diagonal, votes: v });
    }
  }
  return found.sort((a, b) => b.votes - a.votes).slice(0, 32);
}

/**
 * Where the line through `part` breaks: each straight line the edges in a
 * ring around the part (a twentieth of the shorter side, at least 16 px)
 * hold, followed across the part. A line counts on a side when edges along
 * it (its direction ±8°) fill 40 % of the ring's reach there. Lines seen on
 * one side only are said to end only where the picture goes on past the
 * part on the other; what the part is meant to hide (a pole that stops at
 * a car) is for whoever reads it to judge.
 */
export function lineBreaks(picture: Pixels, part: Mask): LineBreak[] {
  const { width, height } = picture;
  const reach = ringReach(width, height);
  const ring = ringOf(part, width, height, reach);
  const edges = edgesOf(picture);
  const least = reach * SIDE * 2;
  const breaks: LineBreak[] = [];
  for (const { theta, rho } of linesIn(edges, ring, width, height, least)) {
    const r = (theta * Math.PI) / 180;
    const [nx, ny] = [Math.cos(r), Math.sin(r)];
    const [dx, dy] = [-ny, nx];
    const diagonal = Math.hypot(width, height);
    const at = (t: number, offset = 0) => {
      const x = Math.round(rho * nx + t * dx + offset * nx);
      const y = Math.round(rho * ny + t * dy + offset * ny);
      return x < 1 || y < 1 || x >= width - 1 || y >= height - 1
        ? -1
        : y * width + x;
    };
    /** Whether an edge of this line is within a pixel of it at t. */
    const edgeAt = (t: number, offset: number) => {
      for (const o of [offset - 1, offset, offset + 1]) {
        const p = at(t, o);
        if (
          p >= 0 &&
          edges.strength[p] >= EDGE &&
          turnBetween(edges.angle[p], theta, 360) <= TURN
        ) {
          return true;
        }
      }
      return false;
    };
    // The runs of the line in the part.
    const runs: [number, number][] = [];
    let start: number | null = null;
    for (let t = -diagonal; t <= diagonal; t++) {
      const p = at(t);
      const inside = p >= 0 && part[p] > 127;
      if (inside && start === null) start = t;
      if (!inside && start !== null) {
        runs.push([start, t - 1]);
        start = null;
      }
    }
    for (const [t1, t2] of runs) {
      if (t2 - t1 < 2) continue;
      /** A side's offset (the middle of those that hold the most edges) and how much of its reach holds edges there; how much of it is in the picture. */
      const side = (from: number, step: number) => {
        let held = -1;
        let offsets: number[] = [];
        let shown = 0;
        for (let i = 1; i <= reach; i++) if (at(from + step * i) >= 0) shown++;
        for (let offset = -SHIFT; offset <= SHIFT; offset++) {
          let count = 0;
          for (let i = 1; i <= reach; i++) {
            if (edgeAt(from + step * i, offset)) count++;
          }
          if (count > held) {
            held = count;
            offsets = [offset];
          } else if (count === held) offsets.push(offset);
        }
        const offset = offsets.reduce((a, b) => a + b, 0) / offsets.length;
        return { offset, held, shown };
      };
      const before = side(t1, -1);
      const after = side(t2, 1);
      const enough = reach * SIDE;
      const point = (t: number) => {
        const p = at(t);
        const x = p % width;
        return {
          x: Math.round((x / width) * 1000) / 1000,
          y: Math.round(((p - x) / width / height) * 1000) / 1000,
        };
      };
      const angle = (theta + 90) % 180;
      const was = before.held >= enough;
      const is = after.held >= enough;
      if (!was && !is) continue;
      if (was !== is) {
        // Seen on one side: it ends, if the picture goes on on the other.
        const other = was ? after : before;
        if (other.shown < enough) continue;
        breaks.push({
          kind: 'ends',
          angle,
          from: point(was ? t1 : t2),
          to: point(was ? t2 : t1),
        });
        continue;
      }
      const shift = after.offset - before.offset;
      if (Math.abs(shift) >= 2) {
        breaks.push({
          kind: 'shifted',
          angle,
          from: point(t1),
          to: point(t2),
          offset: Math.round(Math.abs(shift) * 10) / 10,
        });
        continue;
      }
      let held = 0;
      const middle = Math.round((before.offset + after.offset) / 2);
      for (let t = t1; t <= t2; t++) if (edgeAt(t, middle)) held++;
      if (held / (t2 - t1 + 1) < THROUGH) {
        breaks.push({ kind: 'missing', angle, from: point(t1), to: point(t2) });
      }
    }
  }
  // One break each: a line's two edges (a thin line has one each side,
  // facing apart, so followed the other way) and a shifted line's two
  // halves find the same.
  const apart = (a: LineBreak['from'], b: LineBreak['from']) =>
    Math.hypot((a.x - b.x) * width, (a.y - b.y) * height);
  return breaks.filter(
    (one, i) =>
      !breaks
        .slice(0, i)
        .some(
          (other) =>
            other.kind === one.kind &&
            turnBetween(other.angle, one.angle) <= 3 &&
            Math.min(
              apart(other.from, one.from) + apart(other.to, one.to),
              apart(other.from, one.to) + apart(other.to, one.from),
            ) <=
              4 * SHIFT,
        ),
  );
}
