import type { Stroke } from '../core/types';
import { type RedEyeSettings, redEyeBounds } from './red-eye';

/*
 * The pupil in a small circle put over one eye, and what a flash left in it
 * taken out. What is a pupil is told by how it stands out from what is round
 * it in that circle, not by how red it is by itself: a tan skin is as red as
 * a pale pupil. A person's is redder than its surroundings; a pet's is
 * brighter or more colorful. Levels are RGBA, 0–255: bytes, or floats.
 * Pure.
 */

type Levels = Uint8ClampedArray | Float32Array;
type Kind = NonNullable<RedEyeSettings['kind']>;
/** A circle on a picture, in its pixels. */
export type Circle = { x: number; y: number; r: number };

/** A pupil found: its box, and how much each pixel of it stands out, against what is round it (0 there, 1 in it). */
export type Pupil = {
  x: number;
  y: number;
  width: number;
  height: number;
  /** Its middle, and how far from there it goes. */
  cx: number;
  cy: number;
  reach: number;
  /** Whether it goes on past the circle. */
  open: boolean;
  /** How much more it stands out than what is round it, in levels. */
  over: number;
  /** One a pixel of the box and `EDGE` round it. */
  shares: Float32Array;
  box: { x: number; y: number; width: number; height: number };
  /** Its color, in the middle of its pixels. */
  color: readonly [number, number, number];
  /** What stands out as much is round it, in levels: a skin's own red. */
  round: number;
};

/** It stands out this much at least, in levels, or there is none. */
const LEAST: Readonly<Record<Kind, number>> = { red: 25, pet: 30 };
/** A red pupil is this much of its red redder than green or blue, at least. */
const RED_SHARE = 0.36;
/** Fewer pixels than this are a speck. */
const FEWEST = 5;
/** The glow of a shine ends this far out of its middle, of how far it goes. */
const HALO = 1.5;
/** What is changed of a pupil ends this far past it, of how far it goes. */
const EDGE = 0.7;

const middleOf = (values: number[]) => {
  values.sort((a, b) => a - b);
  return values[values.length >> 1] ?? 0;
};

const between = (from: number, to: number, v: number) =>
  Math.min(1, Math.max(0, (v - from) / (to - from)));

const redOver = (r: number, g: number, b: number) => r - Math.max(g, b);
const lightOf = (r: number, g: number, b: number) =>
  0.3 * r + 0.59 * g + 0.11 * b;
const colorful = (r: number, g: number, b: number) =>
  Math.max(r, g, b) - Math.min(r, g, b);

type Patch = {
  patch: readonly number[];
  open: boolean;
  /** Its box. */
  left: number;
  right: number;
  first: number;
  last: number;
  /** How many times as long as wide it is. */
  long: number;
  /** How much of the ellipse that lies as it does it fills: 1 for a round thing. */
  full: number;
  /** How far out of that ellipse a pixel is: 1 on it. */
  outOf(x: number, y: number): number;
};

/** What shape joined pixels of a picture `w` wide have. */
function shapeOf(
  patch: readonly number[],
  w: number,
): Omit<Patch, 'patch' | 'open'> {
  let [left, right, first, last] = [w, 0, Number.POSITIVE_INFINITY, 0];
  let [mx, my] = [0, 0];
  for (const p of patch) {
    const x = p % w;
    const y = (p - x) / w;
    left = Math.min(left, x);
    right = Math.max(right, x);
    first = Math.min(first, y);
    last = Math.max(last, y);
    mx += x;
    my += y;
  }
  mx /= patch.length;
  my /= patch.length;
  // A pixel is a square, not a point: a twelfth of it each way.
  let [xx, yy, xy] = [1 / 12, 1 / 12, 0];
  for (const p of patch) {
    const x = (p % w) - mx;
    const y = Math.floor(p / w) - my;
    xx += (x * x) / patch.length;
    yy += (y * y) / patch.length;
    xy += (x * y) / patch.length;
  }
  const half = (xx + yy) / 2;
  const apart = Math.hypot((xx - yy) / 2, xy);
  const det = xx * yy - xy * xy;
  return {
    left,
    right,
    first,
    last,
    long: Math.sqrt((half + apart) / Math.max(1e-6, half - apart)),
    full: patch.length / (4 * Math.PI * Math.sqrt(det)),
    outOf(x, y) {
      const [dx, dy] = [x - mx, y - my];
      return (
        Math.sqrt((yy * dx * dx - 2 * xy * dx * dy + xx * dy * dy) / det) / 2
      );
    },
  };
}

/** The pupil in a circle of a picture `width` wide; null when nothing in it stands out as one. */
export function pupilIn(
  data: Levels,
  width: number,
  height: number,
  circle: Circle,
  kind: Kind = 'red',
): Pupil | null {
  const box = redEyeBounds(width, height, {
    x: circle.x - circle.r,
    y: circle.y - circle.r,
    width: 2 * circle.r,
    height: 2 * circle.r,
  });
  const { width: w, height: h } = box;
  if (w < 3 || h < 3) return null;
  const cx = circle.x - box.x;
  const cy = circle.y - box.y;
  const far = (x: number, y: number) =>
    Math.hypot(x + 0.5 - cx, y + 0.5 - cy) / circle.r;
  const at = (x: number, y: number) => ((box.y + y) * width + box.x + x) * 4;

  // How each pixel stands out, against the outer ring of the circle.
  const out = new Float32Array(w * h).fill(Number.NEGATIVE_INFINITY);
  const ring: number[] = [];
  const colors: number[] = [];
  const each = (visit: (x: number, y: number, d: number) => void) => {
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const d = far(x, y);
        if (d <= 1) visit(x, y, d);
      }
    }
  };
  const isPet = kind === 'pet';
  if (isPet) {
    each((x, y, d) => {
      if (d < 0.75) return;
      const p = at(x, y);
      ring.push(lightOf(data[p], data[p + 1], data[p + 2]));
      colors.push(colorful(data[p], data[p + 1], data[p + 2]));
    });
  }
  const light = middleOf(ring);
  const color = middleOf(colors);
  ring.length = 0;
  each((x, y, d) => {
    const p = at(x, y);
    const [r, g, b] = [data[p], data[p + 1], data[p + 2]];
    const v = isPet
      ? Math.hypot(
          Math.max(0, lightOf(r, g, b) - light),
          // A colored rim in the dark is no shine.
          lightOf(r, g, b) > light - 20
            ? 0.8 * Math.max(0, colorful(r, g, b) - color)
            : 0,
        )
      : redOver(r, g, b);
    out[y * w + x] = v;
    if (d >= 0.75) ring.push(v);
  });
  if (ring.length < 4) return null;
  const round = middleOf(ring);

  // What stands out the most, nearest the middle: over a pixel's own noise.
  let peak = -1;
  let most = 0;
  each((x, y, d) => {
    if (!x || !y || x === w - 1 || y === h - 1) return;
    let sum = 0;
    let of = 0;
    for (let j = -1; j <= 1; j++) {
      for (let i = -1; i <= 1; i++) {
        const v = out[(y + j) * w + x + i];
        if (v === Number.NEGATIVE_INFINITY) continue;
        sum += v;
        of++;
      }
    }
    const v = (sum / of - round) * (1 - 0.6 * d);
    if (v > most) {
      most = v;
      peak = y * w + x;
    }
  });
  if (peak < 0) return null;

  // All that is joined to it and more it than what is round it.
  const label = new Uint8Array(w * h);
  const joined = (least: number) => {
    label.fill(0);
    const patch = [peak];
    label[peak] = 1;
    for (let i = 0; i < patch.length; i++) {
      const p = patch[i];
      const x = p % w;
      for (const q of [
        x > 0 ? p - 1 : -1,
        x < w - 1 ? p + 1 : -1,
        p - w,
        p + w,
      ]) {
        if (q < 0 || q >= label.length || label[q] || !(out[q] >= least)) {
          continue;
        }
        label[q] = 1;
        patch.push(q);
      }
    }
    return patch;
  };
  // Half of what it stands out by is its edge. Where that runs on into fur
  // or a lid as bright, more of it is asked for, until it is a round thing.
  let best: (Patch & { over: number }) | null = null;
  for (const share of [0.5, 0.62, 0.74, 0.86]) {
    let top = out[peak];
    let patch: number[] = [];
    for (let turn = 0; turn < 3; turn++) {
      patch = joined(round + (top - round) * share);
      top = Math.max(top * share, middleOf(patch.map((p) => out[p])));
    }
    const over = top - round;
    if (over < LEAST[kind] || patch.length < FEWEST) break;
    const shape = shapeOf(patch, w);
    // Half under its lid a pupil is flat; a lip or a sleeve is longer.
    if (shape.long > 2.6 || shape.full < 0.6) continue;
    const open = patch.some((p) => far(p % w, Math.floor(p / w)) > 0.94);
    const now = { ...shape, patch, open, over };
    if (!best || (best.open && !open) || shape.full > best.full + 0.1) {
      best = now;
    }
    if (!open && shape.full >= 0.85) {
      best = now;
      break;
    }
  }
  if (!best) return null;
  const { patch, open, over, left, right, first, last, outOf } = best;
  const [bw, bh] = [right - left + 1, last - first + 1];
  const channel = (c: number) =>
    middleOf(patch.map((p) => data[at(p % w, Math.floor(p / w)) + c]));
  const own = [channel(0), channel(1), channel(2)] as const;
  if (!isPet && redOver(...own) / Math.max(1, own[0]) < RED_SHARE) return null;

  const reach = Math.max(bw, bh) / 2;
  const edge = Math.max(1, Math.ceil(reach * EDGE));
  const x0 = Math.max(0, left - edge);
  const y0 = Math.max(0, first - edge);
  const near = {
    x: x0,
    y: y0,
    width: Math.min(w, right + 1 + edge) - x0,
    height: Math.min(h, last + 1 + edge) - y0,
  };
  const shares = new Float32Array(near.width * near.height);
  for (let y = 0; y < near.height; y++) {
    for (let x = 0; x < near.width; x++) {
      const away = outOf(x0 + x, y0 + y);
      const v = (out[(y0 + y) * w + x0 + x] - round) / over;
      shares[y * near.width + x] = isPet
        ? // A shine glows past its edge, over fur as bright: the round of it is all there is to go by.
          1 - between(0.8, HALO, away)
        : // Past the round of it, what is as red is something else.
          Math.min(1, Math.max(0, v)) * (1 - between(1.25, 1.7, away));
    }
  }
  return {
    x: box.x + left,
    y: box.y + first,
    width: bw,
    height: bh,
    cx: box.x + left + bw / 2,
    cy: box.y + first + bh / 2,
    reach,
    open,
    over,
    shares,
    box: { ...near, x: box.x + x0, y: box.y + y0 },
    color: own,
    round,
  };
}

/** How wide a circle a press looks in, of the picture's shorter side, the smallest first. */
const LOOKS = [0.008, 0.014, 0.025, 0.045, 0.08, 0.13] as const;
export const EYE_MOST = LOOKS[LOOKS.length - 1];
/** And a pixel's worth of it at least. */
const LEAST_R = 5;

/**
 * The circle a pupil at a place is in: where a hand pressed, or put a circle
 * itself (`r`). It is put on the pupil's middle, with as much round it as it
 * takes to tell it. Null when there is none there.
 */
export function pupilAt(
  data: Levels,
  width: number,
  height: number,
  { x, y, r }: { x: number; y: number; r?: number },
  shortSide: number,
  kind: Kind = 'red',
): { circle: Circle; pupil: Pupil } | null {
  const looks = r
    ? [r, 1.5 * r, 2.2 * r]
    : LOOKS.map((each) => Math.max(LEAST_R, each * shortSide));
  for (const each of looks) {
    const found = pupilIn(data, width, height, { x, y, r: each }, kind);
    // Of what is larger than the circle nothing round it is seen.
    if (!found || found.open) continue;
    const off = Math.hypot(found.cx - x, found.cy - y);
    if (off > Math.max(0.75 * each, found.reach)) continue;
    const circle = {
      x: found.cx,
      y: found.cy,
      r: Math.max(LEAST_R, found.reach * 1.9),
    };
    const again = pupilIn(data, width, height, circle, kind);
    if (again && !again.open) return { circle, pupil: again };
    return { circle: { x, y, r: each }, pupil: found };
  }
  return null;
}

/** An eye's mark on a layer: a dab where it is. */
export const eyeMark = (
  { x, y, r }: Circle,
  width: number,
  height: number,
): Stroke => ({
  erase: false,
  size: (200 * r) / Math.min(width, height),
  points: [x / width, y / height],
});

/** Where a mark is on a picture that large. */
export const eyeCircle = (
  { points, size }: Pick<Stroke, 'points' | 'size'>,
  width: number,
  height: number,
): Circle => ({
  x: points[0] * width,
  y: points[1] * height,
  r: Math.max(LEAST_R - 1, (size / 200) * Math.min(width, height)),
});

/** Takes what a flash left out of a pupil. */
export function fixPupil(
  data: Levels,
  width: number,
  { box, shares, color, round, cx, cy, reach }: Pupil,
  { pupil, darken, kind = 'red', catchlight = false }: RedEyeSettings,
) {
  // How far out of its middle it is still it: all that stands out, or its core.
  const wide = pupil / 100;
  const from = 0.36 * (1 - wide);
  const to = 0.95 - 0.5 * wide;
  const dark = (darken / 100) ** 0.7;
  const isPet = kind === 'pet';
  const own = Math.max(
    1,
    isPet ? lightOf(...color) : Math.max(color[1], color[2]),
  );
  // As dark as pupils are, whatever a bright flash left of it.
  const goal = Math.min(own, own ** (1 - dark) * 8 ** dark);
  const down = goal / own;
  for (let y = 0; y < box.height; y++) {
    for (let x = 0; x < box.width; x++) {
      const m = between(from, to, shares[y * box.width + x]);
      if (m <= 0) continue;
      const p = ((box.y + y) * width + box.x + x) * 4;
      const [r, g, b] = [data[p], data[p + 1], data[p + 2]];
      if (isPet) {
        for (let c = 0; c < 3; c++) data[p + c] += (goal - data[p + c]) * m;
        continue;
      }
      const rest = Math.max(g, b);
      const red = Math.max(0, r - rest - (1 - m) * Math.max(0, round));
      const k = 1 - m * (1 - down);
      data[p] = (r - red * Math.min(1, m * 4)) * k;
      data[p + 1] = g * k;
      data[p + 2] = b * k;
    }
  }
  if (isPet && catchlight) {
    // A soft white dot, high on its left.
    const radius = Math.max(0.8, reach * 0.15);
    const soft = Math.max(1, radius * 0.8);
    const [lx, ly] = [cx - reach * 0.35, cy - reach * 0.35];
    const [x0, x1] = [
      Math.floor(lx - radius - soft),
      Math.ceil(lx + radius + soft),
    ];
    const [y0, y1] = [
      Math.floor(ly - radius - soft),
      Math.ceil(ly + radius + soft),
    ];
    for (let y = Math.max(0, y0); y < y1; y++) {
      for (let x = Math.max(0, x0); x < Math.min(width, x1); x++) {
        const p = (y * width + x) * 4;
        if (p + 3 >= data.length) continue;
        const d = Math.hypot(x + 0.5 - lx, y + 0.5 - ly);
        const m = 1 - between(radius - soft / 2, radius + soft / 2, d);
        for (let c = 0; c < 3; c++) data[p + c] += (250 - data[p + c]) * m;
      }
    }
  }
}

type Box = { x: number; y: number; width: number; height: number };

/** An eye of a picture that large, and the part of it all that is told and changed of it is in. */
export function eyePart(
  eye: Pick<Stroke, 'points' | 'size'>,
  width: number,
  height: number,
): { circle: Circle; box: Box } {
  const circle = eyeCircle(eye, width, height);
  const { x, y, r } = circle;
  const box = redEyeBounds(width, height, {
    x: x - r,
    y: y - r,
    width: 2 * r,
    height: 2 * r,
  });
  return { circle: { x: x - box.x, y: y - box.y, r }, box };
}

/**
 * Fixes the eyes marked on a picture that is read and written in parts; how
 * many had a pupil to fix. All are told before any is changed: one near
 * another reads it as it was.
 */
export function fixEyes(
  {
    width,
    height,
    read,
    write,
  }: {
    width: number;
    height: number;
    read(box: Box): Levels;
    write(box: Box, data: Levels): void;
  },
  eyes: readonly Pick<Stroke, 'points' | 'size'>[],
  settings: RedEyeSettings,
): number {
  const found = eyes.flatMap((eye) => {
    const { circle, box } = eyePart(eye, width, height);
    if (box.width < 3 || box.height < 3) return [];
    const { width: w, height: h } = box;
    const pupil = pupilIn(read(box), w, h, circle, settings.kind);
    return pupil ? [{ pupil, box }] : [];
  });
  for (const { pupil, box } of found) {
    const data = read(box);
    fixPupil(data, box.width, pupil, settings);
    write(box, data);
  }
  return found.length;
}
