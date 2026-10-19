import type { Match } from './features';

/*
 * How one photo's points land on another's: a homography (a flat scene, or
 * a camera turning on the spot), a similarity (moved, turned and scaled),
 * or a plain move; fit by least squares to matched points (Hartley's
 * normalized DLT for the homography) inside RANSAC, so wrong matches don't
 * pull it. Matrices are 3 × 3, row by row. Pure.
 */

export type Homography = number[];

export type Model = 'homography' | 'similarity' | 'translation';

export const IDENTITY_H: Homography = [1, 0, 0, 0, 1, 0, 0, 0, 1];

export function applyH(h: Homography, x: number, y: number): [number, number] {
  const w = h[6] * x + h[7] * y + h[8];
  return [(h[0] * x + h[1] * y + h[2]) / w, (h[3] * x + h[4] * y + h[5]) / w];
}

export function multiplyH(a: Homography, b: Homography): Homography {
  const out = new Array(9).fill(0);
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      for (let k = 0; k < 3; k++) out[r * 3 + c] += a[r * 3 + k] * b[k * 3 + c];
    }
  }
  return out;
}

export function invertH(h: Homography): Homography | null {
  const [a, b, c, d, e, f, g, i, j] = h;
  const A = e * j - f * i;
  const B = -(d * j - f * g);
  const C = d * i - e * g;
  const det = a * A + b * B + c * C;
  if (!Number.isFinite(det) || Math.abs(det) < 1e-12) return null;
  return [
    A / det,
    -(b * j - c * i) / det,
    (b * f - c * e) / det,
    B / det,
    (a * j - c * g) / det,
    -(a * f - c * d) / det,
    C / det,
    -(a * i - b * g) / det,
    (a * e - b * d) / det,
  ];
}

/** Solves `m` x = `v` (n × n, row by row) by elimination; null when singular. */
export function solve(m: number[][], v: number[]): number[] | null {
  const n = v.length;
  const a = m.map((row, r) => [...row, v[r]]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(a[r][col]) > Math.abs(a[pivot][col])) pivot = r;
    }
    if (Math.abs(a[pivot][col]) < 1e-12) return null;
    [a[col], a[pivot]] = [a[pivot], a[col]];
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = a[r][col] / a[col][col];
      for (let c = col; c <= n; c++) a[r][c] -= factor * a[col][c];
    }
  }
  return a.map((row, r) => row[n] / row[r]);
}

/** Least squares for rows of A x = b, through the normal equations. */
function leastSquares(rows: number[][], values: number[]): number[] | null {
  const n = rows[0].length;
  const ata = Array.from({ length: n }, () => new Array(n).fill(0));
  const atb = new Array(n).fill(0);
  rows.forEach((row, k) => {
    for (let i = 0; i < n; i++) {
      atb[i] += row[i] * values[k];
      for (let j = 0; j < n; j++) ata[i][j] += row[i] * row[j];
    }
  });
  return solve(ata, atb);
}

/** Moves and scales points so their mean is 0 and mean distance √2. */
function normalizer(points: [number, number][]): Homography {
  let mx = 0;
  let my = 0;
  for (const [x, y] of points) {
    mx += x;
    my += y;
  }
  mx /= points.length;
  my /= points.length;
  let spread = 0;
  for (const [x, y] of points) spread += Math.hypot(x - mx, y - my);
  const s = Math.SQRT2 / (spread / points.length || 1);
  return [s, 0, -s * mx, 0, s, -s * my, 0, 0, 1];
}

/** The homography taking each match's a to its b (4 matches or more). */
export function fitHomography(matches: Match[]): Homography | null {
  if (matches.length < 4) return null;
  const na = normalizer(matches.map((m) => [m.ax, m.ay]));
  const nb = normalizer(matches.map((m) => [m.bx, m.by]));
  const rows: number[][] = [];
  const values: number[] = [];
  for (const m of matches) {
    const [x, y] = applyH(na, m.ax, m.ay);
    const [u, v] = applyH(nb, m.bx, m.by);
    rows.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
    values.push(u);
    rows.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
    values.push(v);
  }
  const h = leastSquares(rows, values);
  if (!h) return null;
  const inner = [...h, 1];
  const back = invertH(nb);
  if (!back) return null;
  const out = multiplyH(back, multiplyH(inner, na));
  const scale = out[8];
  if (!Number.isFinite(scale) || Math.abs(scale) < 1e-12) return null;
  return out.map((value) => value / scale);
}

/** The similarity (move, turn, even scale) taking each a to its b. */
export function fitSimilarity(matches: Match[]): Homography | null {
  if (matches.length < 2) return null;
  const rows: number[][] = [];
  const values: number[] = [];
  for (const m of matches) {
    rows.push([m.ax, -m.ay, 1, 0]);
    values.push(m.bx);
    rows.push([m.ay, m.ax, 0, 1]);
    values.push(m.by);
  }
  const s = leastSquares(rows, values);
  if (!s) return null;
  const [a, b, tx, ty] = s;
  return [a, -b, tx, b, a, ty, 0, 0, 1];
}

export function fitTranslation(matches: Match[]): Homography | null {
  if (!matches.length) return null;
  let dx = 0;
  let dy = 0;
  for (const m of matches) {
    dx += m.bx - m.ax;
    dy += m.by - m.ay;
  }
  return [1, 0, dx / matches.length, 0, 1, dy / matches.length, 0, 0, 1];
}

const FIT = {
  homography: { fit: fitHomography, size: 4 },
  similarity: { fit: fitSimilarity, size: 2 },
  translation: { fit: fitTranslation, size: 1 },
} satisfies Record<
  Model,
  { fit: (m: Match[]) => Homography | null; size: number }
>;

/** A small seeded random: the same photos stitch the same every time. */
function random(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const errorOf = (h: Homography, m: Match) => {
  const [x, y] = applyH(h, m.ax, m.ay);
  return Math.hypot(x - m.bx, y - m.by);
};

/**
 * The `model` most matches agree with (within `threshold` pixels), fit
 * again to all of them; null when fewer than `least` agree.
 */
export function ransac(
  matches: Match[],
  model: Model,
  { threshold = 3, iterations = 800, least = 8, seed = 1 } = {},
): { h: Homography; inliers: Match[] } | null {
  const { fit, size } = FIT[model];
  if (matches.length < Math.max(size, least)) return null;
  const next = random(seed);
  let best: Match[] = [];
  for (let round = 0; round < iterations; round++) {
    const picked = new Set<number>();
    while (picked.size < size) picked.add(Math.floor(next() * matches.length));
    const h = fit([...picked].map((k) => matches[k]));
    if (!h) continue;
    const agree = matches.filter((m) => errorOf(h, m) < threshold);
    if (agree.length > best.length) best = agree;
  }
  if (best.length < least) return null;
  const h = fit(best);
  if (!h) return null;
  const inliers = matches.filter((m) => errorOf(h, m) < threshold);
  return inliers.length < least ? null : { h: fit(inliers) ?? h, inliers };
}
