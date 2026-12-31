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
  // Between the pixels, where a curve through the peak and its neighbours is highest.
  const past = (p: number, step: number) => {
    const before = response[p - step];
    const after = response[p + step];
    const bend = before - 2 * response[p] + after;
    return bend < 0
      ? Math.max(-0.5, Math.min(0.5, (before - after) / (2 * bend)))
      : 0;
  };
  return kept.slice(0, max).map(({ x, y }) => {
    const p = y * width + x;
    return [x + past(p, 1), y + past(p, width)];
  });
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

/** How far apart two descriptions are, squared; once past `most`, only that they are. */
const distance = (a: Float32Array, b: Float32Array, most: number) => {
  let sum = 0;
  for (let k = 0; k < a.length; k += GRID) {
    for (let j = k; j < k + GRID; j++) {
      const d = a[j] - b[j];
      sum += d * d;
    }
    if (sum > most) return sum;
  }
  return sum;
};

function nearest(from: Feature, to: Feature[]) {
  let best = -1;
  let first = Number.POSITIVE_INFINITY;
  let second = Number.POSITIVE_INFINITY;
  for (let k = 0; k < to.length; k++) {
    const d = distance(from.descriptor, to[k].descriptor, second);
    if (d < first) {
      second = first;
      first = d;
      best = k;
    } else if (d < second) second = d;
  }
  return { best, first, second };
}

/**
 * Pairs of features that describe the same place: each the other's nearest,
 * and nearer than `ratio` of the next nearest (Lowe's test).
 */
export function matchFeatures(
  a: Feature[],
  b: Feature[],
  ratio = 0.8,
): Match[] {
  const out: Match[] = [];
  const square = ratio * ratio;
  const nearerTo = (other: Feature, than: Feature, by: number) =>
    a.some(
      (each) =>
        each !== than && distance(each.descriptor, other.descriptor, by) < by,
    );
  for (const feature of a) {
    const there = nearest(feature, b);
    if (there.best < 0 || there.first > square * there.second) continue;
    const other = b[there.best];
    if (nearerTo(other, feature, there.first)) continue;
    out.push({ ax: feature.x, ay: feature.y, bx: other.x, by: other.y });
  }
  return out;
}
