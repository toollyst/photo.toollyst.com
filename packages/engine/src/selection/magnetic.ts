/*
 * Photoshop's Magnetic Lasso: between each point clicked and the next,
 * the path that keeps to the strongest edges (a live wire: the cheapest
 * way across the picture, cheap where the brightness changes most),
 * looked for only within `width` pixels of the straight line between
 * them. Pure: Vitest checks it in Node.
 */

export type MagneticOptions = {
  /** How far from the line between two points an edge is looked for, in pixels. */
  width?: number;
  /** 1–100: edges fainter than this % of the strongest are not followed. */
  contrast?: number;
  /** Back from the last point to the first (the lasso's); an open line from the first to the last when false (the Magnetic Pen's). */
  closed?: boolean;
};

type XY = { x: number; y: number };

/** How much the brightness changes at each pixel (Sobel), 0–1 of the most. */
export function edgeStrength(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
): Float32Array {
  const gray = new Float32Array(width * height);
  for (let p = 0; p < gray.length; p++) {
    const a = rgba[p * 4 + 3] / 255;
    gray[p] =
      (0.299 * rgba[p * 4] +
        0.587 * rgba[p * 4 + 1] +
        0.114 * rgba[p * 4 + 2]) *
      a;
  }
  const at = (x: number, y: number) =>
    gray[
      Math.min(height - 1, Math.max(0, y)) * width +
        Math.min(width - 1, Math.max(0, x))
    ];
  const strength = new Float32Array(width * height);
  let most = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const gx =
        at(x + 1, y - 1) +
        2 * at(x + 1, y) +
        at(x + 1, y + 1) -
        at(x - 1, y - 1) -
        2 * at(x - 1, y) -
        at(x - 1, y + 1);
      const gy =
        at(x - 1, y + 1) +
        2 * at(x, y + 1) +
        at(x + 1, y + 1) -
        at(x - 1, y - 1) -
        2 * at(x, y - 1) -
        at(x + 1, y - 1);
      const g = Math.hypot(gx, gy);
      strength[y * width + x] = g;
      if (g > most) most = g;
    }
  }
  if (most > 0) for (let p = 0; p < strength.length; p++) strength[p] /= most;
  return strength;
}

/** A min-heap of pixel indices by cost. */
class Heap {
  private items: number[] = [];
  private costs: number[] = [];
  get size() {
    return this.items.length;
  }
  push(item: number, cost: number) {
    const { items, costs } = this;
    let i = items.length;
    items.push(item);
    costs.push(cost);
    while (i > 0) {
      const up = (i - 1) >> 1;
      if (costs[up] <= costs[i]) break;
      [items[up], items[i]] = [items[i], items[up]];
      [costs[up], costs[i]] = [costs[i], costs[up]];
      i = up;
    }
  }
  pop(): [number, number] {
    const { items, costs } = this;
    const top: [number, number] = [items[0], costs[0]];
    const lastItem = items.pop() as number;
    const lastCost = costs.pop() as number;
    if (items.length) {
      items[0] = lastItem;
      costs[0] = lastCost;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let low = i;
        if (l < items.length && costs[l] < costs[low]) low = l;
        if (r < items.length && costs[r] < costs[low]) low = r;
        if (low === i) break;
        [items[low], items[i]] = [items[i], items[low]];
        [costs[low], costs[i]] = [costs[i], costs[low]];
        i = low;
      }
    }
    return top;
  }
}

/** How far `p` is from the segment `a`–`b`. */
function fromSegment(p: XY, a: XY, b: XY): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = dx * dx + dy * dy;
  const t =
    length > 0
      ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / length))
      : 0;
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

const STEPS = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, Math.SQRT2],
  [1, -1, Math.SQRT2],
  [-1, 1, Math.SQRT2],
  [-1, -1, Math.SQRT2],
] as const;

/** The cheapest way from `a` to `b` (pixels) within `band` of their line; its pixels from `a` on. */
function wire(
  cost: Float32Array,
  width: number,
  height: number,
  a: XY,
  b: XY,
  band: number,
): XY[] {
  const start = Math.round(a.y) * width + Math.round(a.x);
  const goal = Math.round(b.y) * width + Math.round(b.x);
  const x0 = Math.max(0, Math.floor(Math.min(a.x, b.x) - band));
  const x1 = Math.min(width - 1, Math.ceil(Math.max(a.x, b.x) + band));
  const y0 = Math.max(0, Math.floor(Math.min(a.y, b.y) - band));
  const y1 = Math.min(height - 1, Math.ceil(Math.max(a.y, b.y) + band));
  const w = x1 - x0 + 1;
  const index = (x: number, y: number) => (y - y0) * w + (x - x0);
  const best = new Float64Array(w * (y1 - y0 + 1)).fill(Infinity);
  const from = new Int32Array(best.length).fill(-1);
  const heap = new Heap();
  best[index(start % width, (start / width) | 0)] = 0;
  heap.push(start, 0);
  while (heap.size) {
    const [p, spent] = heap.pop();
    if (p === goal) break;
    const px = p % width;
    const py = (p / width) | 0;
    if (spent > best[index(px, py)]) continue;
    for (const [dx, dy, step] of STEPS) {
      const x = px + dx;
      const y = py + dy;
      if (x < x0 || x > x1 || y < y0 || y > y1) continue;
      if (fromSegment({ x, y }, a, b) > band) continue;
      const q = y * width + x;
      const next = spent + cost[q] * step;
      const k = index(x, y);
      if (next < best[k]) {
        best[k] = next;
        from[k] = p;
        heap.push(q, next);
      }
    }
  }
  const path: XY[] = [];
  let p = goal;
  if (from[index(goal % width, (goal / width) | 0)] === -1 && goal !== start) {
    // Not reached: the straight line.
    return [a, b];
  }
  while (p !== -1) {
    path.push({ x: p % width, y: (p / width) | 0 });
    if (p === start) break;
    p = from[index(p % width, (p / width) | 0)];
  }
  return path.reverse();
}

/**
 * The Magnetic Lasso's outline through `points` (pixels of the picture
 * `rgba` is), each to the next and the last back to the first along the
 * strongest edges near the line between them; its pixels in order. Not
 * `closed`, the line ends at the last point (the Magnetic Pen's).
 */
export function magneticPath(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  points: readonly XY[],
  { width: band = 10, contrast = 10, closed = true }: MagneticOptions = {},
): XY[] {
  const inside = points.map((point) => ({
    x: Math.min(width - 1, Math.max(0, point.x)),
    y: Math.min(height - 1, Math.max(0, point.y)),
  }));
  if (inside.length < 2) return inside;
  const strength = edgeStrength(rgba, width, height);
  const floor = Math.max(0, Math.min(100, contrast)) / 100;
  // Cheap along strong edges, dear across flat ground; never free, so
  // the way stays short where nothing pulls.
  const cost = new Float32Array(strength.length);
  for (let p = 0; p < cost.length; p++) {
    const g = strength[p] >= floor ? strength[p] : 0;
    cost[p] = 1 - g + 0.05;
  }
  const reach = Math.max(1, band);
  const anchors = inside.map((point) =>
    snapped(strength, width, height, point, reach, floor),
  );
  const outline: XY[] = [];
  const parts = closed ? anchors.length : anchors.length - 1;
  for (let i = 0; i < parts; i++) {
    const a = anchors[i];
    const b = anchors[(i + 1) % anchors.length];
    const part = wire(cost, width, height, a, b, reach);
    outline.push(...part.slice(0, -1));
  }
  if (!closed) {
    // Its pixels as they are: whoever takes an open line fits its curves.
    outline.push(anchors[anchors.length - 1]);
    return outline;
  }
  return simplified(outline, 0.75);
}

/**
 * A point clicked moved onto the strongest edge within `reach` of it (as
 * Photoshop's fastening points), the nearer of equal ones; where it is
 * when none is as strong as `floor`.
 */
function snapped(
  strength: Float32Array,
  width: number,
  height: number,
  point: XY,
  reach: number,
  floor: number,
): XY {
  const cx = Math.round(point.x);
  const cy = Math.round(point.y);
  const r = Math.ceil(reach);
  let best = { x: cx, y: cy };
  let most = floor > 0 ? floor : 1e-6;
  let nearest = Infinity;
  for (let y = Math.max(0, cy - r); y <= Math.min(height - 1, cy + r); y++) {
    for (let x = Math.max(0, cx - r); x <= Math.min(width - 1, cx + r); x++) {
      const distance = Math.hypot(x - point.x, y - point.y);
      if (distance > reach) continue;
      const g = strength[y * width + x];
      const stronger = g > most + 1e-6;
      if (stronger || (g >= most - 1e-6 && distance < nearest)) {
        if (stronger) most = g;
        nearest = distance;
        best = { x, y };
      }
    }
  }
  return best;
}

/** A closed line with the points that bend it less than `tolerance` pixels dropped (Douglas–Peucker). */
function simplified(points: XY[], tolerance: number): XY[] {
  if (points.length < 4) return points;
  const keep = new Uint8Array(points.length + 1);
  const ring = [...points, points[0]];
  keep[0] = 1;
  keep[ring.length - 1] = 1;
  // The farthest point from the first splits the ring in two.
  let far = 1;
  for (let i = 1; i < points.length; i++) {
    if (
      Math.hypot(ring[i].x - ring[0].x, ring[i].y - ring[0].y) >
      Math.hypot(ring[far].x - ring[0].x, ring[far].y - ring[0].y)
    ) {
      far = i;
    }
  }
  keep[far] = 1;
  const spans: [number, number][] = [
    [0, far],
    [far, ring.length - 1],
  ];
  while (spans.length) {
    const [from, to] = spans.pop() as [number, number];
    let most = 0;
    let at = -1;
    for (let i = from + 1; i < to; i++) {
      const d = fromSegment(ring[i], ring[from], ring[to]);
      if (d > most) {
        most = d;
        at = i;
      }
    }
    if (at >= 0 && most > tolerance) {
      keep[at] = 1;
      spans.push([from, at], [at, to]);
    }
  }
  return points.filter((_, i) => keep[i]);
}
