import { boxBlur } from '../core/pixels/box-blur';

/*
 * Points two photos of one scene share (the first step of a panorama):
 * Harris corners, spread over the picture, each described by the blurred
 * patch round it (8 × 8 samples 4 pixels apart, over its own mean and
 * spread, as in Brown, Szeliski and Winder's MOPS), and matched by the
 * nearest description that is clearly nearer than the next. Gray floats
 * 0–1 in, pure.
 */

export type Gray = { data: Float32Array; width: number; height: number };

export type Feature = { x: number; y: number; descriptor: Float32Array };

export type Match = { ax: number; ay: number; bx: number; by: number };

const GRID = 8;
const STEP = 4;
/** How far a description reaches from its point. */
const REACH = (GRID / 2) * STEP;

function sobel(gray: Gray) {
  const { data, width, height } = gray;
  const gx = new Float32Array(width * height);
  const gy = new Float32Array(width * height);
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const p = y * width + x;
      const tl = data[p - width - 1];
      const t = data[p - width];
      const tr = data[p - width + 1];
      const l = data[p - 1];
      const r = data[p + 1];
      const bl = data[p + width - 1];
      const b = data[p + width];
      const br = data[p + width + 1];
      gx[p] = tr + 2 * r + br - tl - 2 * l - bl;
      gy[p] = bl + 2 * b + br - tl - 2 * t - tr;
    }
  }
  return { gx, gy };
}

/** Each pixel's Harris corner strength. */
export function harrisResponse(gray: Gray): Float32Array {
  const { width, height } = gray;
  const { gx, gy } = sobel(gray);
  const count = width * height;
  const xx = new Float32Array(count);
  const yy = new Float32Array(count);
  const xy = new Float32Array(count);
  for (let p = 0; p < count; p++) {
    xx[p] = gx[p] * gx[p];
    yy[p] = gy[p] * gy[p];
    xy[p] = gx[p] * gy[p];
  }
  for (const m of [xx, yy, xy]) boxBlur(m, width, height, 1.5, 1);
  const out = new Float32Array(count);
  for (let p = 0; p < count; p++) {
    const trace = xx[p] + yy[p];
    out[p] = xx[p] * yy[p] - xy[p] * xy[p] - 0.04 * trace * trace;
  }
  return out;
}

/**
 * Up to `max` corners, the strongest in each cell of a grid first so they
 * cover the picture (a panorama overlaps at its edges), none closer than a
 * description's reach to the edge.
 */
export function corners(gray: Gray, max = 600): [number, number][] {
  const { width, height } = gray;
  const response = harrisResponse(gray);
  let peak = 0;
  for (const v of response) peak = Math.max(peak, v);
  const floor = peak * 1e-4;
  const found: { x: number; y: number; v: number }[] = [];
  for (let y = REACH + 1; y < height - REACH - 1; y++) {
    for (let x = REACH + 1; x < width - REACH - 1; x++) {
      const p = y * width + x;
      const v = response[p];
      if (v <= floor) continue;
      let top = true;
      for (let dy = -2; dy <= 2 && top; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          if ((dx || dy) && response[p + dy * width + dx] >= v) {
            top = false;
            break;
          }
        }
      }
      if (top) found.push({ x, y, v });
    }
  }
  const cells = 8;
  const perCell = Math.ceil(max / (cells * cells));
  const byCell = new Map<number, typeof found>();
  for (const corner of found) {
    const cell =
      Math.floor((corner.y / height) * cells) * cells +
      Math.floor((corner.x / width) * cells);
    const list = byCell.get(cell) ?? [];
    list.push(corner);
    byCell.set(cell, list);
  }
  const kept: typeof found = [];
  for (const list of byCell.values()) {
    list.sort((a, b) => b.v - a.v);
    kept.push(...list.slice(0, perCell));
  }
  kept.sort((a, b) => b.v - a.v);
  return kept.slice(0, max).map(({ x, y }) => [x, y]);
}

/** The corners of `gray` with their descriptions. */
export function features(gray: Gray, max = 600): Feature[] {
  const { width, height } = gray;
  const soft = Float32Array.from(gray.data);
  boxBlur(soft, width, height, STEP / 2, 1);
  return corners(gray, max).map(([x, y]) => {
    const descriptor = new Float32Array(GRID * GRID);
    let sum = 0;
    for (let j = 0; j < GRID; j++) {
      for (let i = 0; i < GRID; i++) {
        const sx = Math.round(x + (i - GRID / 2 + 0.5) * STEP);
        const sy = Math.round(y + (j - GRID / 2 + 0.5) * STEP);
        const v = soft[sy * width + sx];
        descriptor[j * GRID + i] = v;
        sum += v;
      }
    }
    const mean = sum / descriptor.length;
    let spread = 0;
    for (let k = 0; k < descriptor.length; k++) {
      descriptor[k] -= mean;
      spread += descriptor[k] * descriptor[k];
    }
    const scale = 1 / (Math.sqrt(spread / descriptor.length) || 1);
    for (let k = 0; k < descriptor.length; k++) descriptor[k] *= scale;
    return { x, y, descriptor };
  });
}

const distance = (a: Float32Array, b: Float32Array) => {
  let sum = 0;
  for (let k = 0; k < a.length; k++) {
    const d = a[k] - b[k];
    sum += d * d;
  }
  return sum;
};

function nearest(from: Feature, to: Feature[]) {
  let best = -1;
  let first = Number.POSITIVE_INFINITY;
  let second = Number.POSITIVE_INFINITY;
  for (let k = 0; k < to.length; k++) {
    const d = distance(from.descriptor, to[k].descriptor);
    if (d < first) {
      second = first;
      first = d;
      best = k;
    } else if (d < second) second = d;
  }
  return { best, first, second };
}

/**
 * Pairs of features that describe the same place, by their places in `a`
 * and `b`: each the other's nearest, and nearer than `ratio` of the next
 * nearest (Lowe's test). By their descriptors alone, so the same pairs
 * wherever the points are moved to.
 */
export function matchIndices(
  a: Feature[],
  b: Feature[],
  ratio = 0.8,
): [number, number][] {
  const out: [number, number][] = [];
  const square = ratio * ratio;
  for (const [i, feature] of a.entries()) {
    const there = nearest(feature, b);
    if (there.best < 0 || there.first > square * there.second) continue;
    const back = nearest(b[there.best], a);
    if (a[back.best] !== feature) continue;
    out.push([i, there.best]);
  }
  return out;
}

/** The pairs `matchIndices` finds, as their points. */
export function matchFeatures(
  a: Feature[],
  b: Feature[],
  ratio = 0.8,
): Match[] {
  return matchIndices(a, b, ratio).map(([i, j]) => ({
    ax: a[i].x,
    ay: a[i].y,
    bx: b[j].x,
    by: b[j].y,
  }));
}
