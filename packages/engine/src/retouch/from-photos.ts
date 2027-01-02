import { boxBlur } from '../core/pixels/box-blur';
import type { Size } from '../core/types';
import { alignWhere, type Warp } from '../stack/align';
import {
  type Feature,
  features,
  type Gray,
  matchFeatures,
} from '../stack/features';
import {
  applyH,
  type Homography,
  multiplyH,
  ransac,
} from '../stack/homography';
import { solveMembrane } from './membrane';
import {
  boundsOf,
  CLEAR,
  clipBox,
  type LevelPixels,
  type PixelBox,
} from './pixels';

/*
 * A hole filled by what another shot of the same place shows there: someone
 * who walked through, a face that blinked, a glare that moved. The other
 * shot is found by the points both share (a homography), laid right once
 * more by the edges round the hole alone, its light made this one's, and
 * the little left apart at the hole's edge bent away over the whole hole
 * (the membrane of healing). Pure but for reading the shots.
 */

/** Another shot, read as it is needed. */
export type OtherShot = Size & {
  /** All of it, gray 0–1, its longer side `side`. */
  gray: (side: number) => Promise<Gray>;
  /** A box of it (inside it) as levels, `width` × `height`. */
  read: (box: PixelBox, width: number, height: number) => Promise<LevelPixels>;
};

/** What is filled: the picture round the hole (`around`, at `area` of all of it), the hole in it (1s), and what else of it isn't the scene's yet (`unseen`: the hole and others). */
export type PlaceToFill = {
  area: PixelBox;
  around: LevelPixels;
  hole: Uint8Array;
  unseen?: Uint8Array;
};

/** Another shot, and where the picture's pixels may be in it. */
export type PlacedShot = { shot: OtherShot; maps: Homography[] };

/** The longer side shots are looked at for the points they share. */
export const SHARED_SIDE = 1024;
/** The other shot is looked at this much smaller and larger too: one of them may be cropped. */
const SIDES = [1, 0.75, 1.33];
/** Of how many points, at most. */
const POINTS = 800;
/** Two shots of one place share at least this many. */
const SHARED = 12;
/** What is round the hole is laid right on a copy whose longer side is no more than this. */
const NEAR_SIDE = 900;
/** Of a hole, as much may be past the other shot's edge, to be run on from what is there. */
const MISSING = 0.02;
/** How alike what is round the hole must be in both for them to be of one place (a correlation), where there is anything to see (`SEEN` levels of spread). */
const ALIKE = 0.5;
const SEEN = 5;
/** As alike as this, the shot lies right: no other way is tried. */
const SURE = 0.9;
/** A difference past this many levels says no more: something else stands there. */
const APART = 48;

export const NOT_THERE =
  'The other photos don’t show this place. Pick one taken of the same scene.';
export const NOT_ALL_THERE =
  'The other photos don’t reach all of this place. Pick one that shows all of it.';
export const NO_PHOTO =
  'Pick another open photo of the same scene to fill from.';

/** A picture's pixel middles to those of a copy `by` as large. */
const sized = (x: number, y = x): Homography => [
  x,
  0,
  (x - 1) / 2,
  0,
  y,
  (y - 1) / 2,
  0,
  0,
  1,
];
const moved = (x: number, y: number): Homography => [1, 0, x, 0, 1, y, 0, 0, 1];
const ofWarp = ([a, b, c, d, e, f]: Warp): Homography => [
  a,
  c,
  e,
  b,
  d,
  f,
  0,
  0,
  1,
];
const through = (...maps: Homography[]) => maps.reduce(multiplyH);

/** A map that neither mirrors, nor makes much larger or smaller, nor bends what is there much. */
function isSame(h: Homography, { width, height }: Size): boolean {
  const points = [
    [0, 0],
    [width, 0],
    [width, height],
    [0, height],
  ].map(([x, y]) => applyH(h, x, y));
  const turns = points.map(([x, y], k) => {
    const [x1, y1] = points[(k + 1) % 4];
    const [x2, y2] = points[(k + 2) % 4];
    return ((x1 - x) * (y2 - y1) - (y1 - y) * (x2 - x1)) / (width * height);
  });
  return Math.min(...turns) > 0.1 && Math.max(...turns) < 10;
}

/** Where the points of this picture are in the other, by what both share; nothing where they share too little. */
async function byShared(
  points: Feature[],
  gray: Gray,
  size: Size,
  there: OtherShot,
): Promise<Homography | null> {
  const longer = Math.max(there.width, there.height);
  for (const by of SIDES) {
    const side = Math.min(longer, Math.round(SHARED_SIDE * by));
    const other = await there.gray(side);
    const found = ransac(
      matchFeatures(points, features(other, POINTS)),
      'homography',
      { least: SHARED, threshold: 3 },
    );
    if (!found) continue;
    const map = through(
      sized(there.width / other.width, there.height / other.height),
      found.h,
      sized(gray.width / size.width, gray.height / size.height),
    );
    if (isSame(map, size)) return map;
  }
  return null;
}

/** Where the pixels of a `size` picture (`gray`: a smaller copy of it, 0–1) may be in each of the other shots. */
export async function placedShots(
  size: Size,
  gray: Gray,
  shots: readonly OtherShot[],
  check: () => void = () => {},
): Promise<PlacedShot[]> {
  const points = features(gray, POINTS);
  const out: PlacedShot[] = [];
  for (const shot of shots) {
    const shared = await byShared(points, gray, size, shot);
    check();
    // As they lie too, when both are of one shape: shots from a tripod, of a plain wall.
    const across = shot.width / size.width;
    const down = shot.height / size.height;
    const asTheyLie = Math.abs(across / down - 1) < 0.01;
    out.push({
      shot,
      maps: [
        ...(shared ? [shared] : []),
        ...(asTheyLie ? [sized(across, down)] : []),
      ],
    });
  }
  return out;
}

/** Catmull–Rom's weights of the four pixels round `t` (0–1) past the second. */
function cubic(t: number, out: Float64Array) {
  const t2 = t * t;
  const t3 = t2 * t;
  out[0] = (-t3 + 2 * t2 - t) / 2;
  out[1] = (3 * t3 - 5 * t2 + 2) / 2;
  out[2] = (-3 * t3 + 4 * t2 + t) / 2;
  out[3] = (t3 - t2) / 2;
}

/** `width` × `height` levels, each read from `from` where `map` says; clear past it. */
export function readThrough(
  from: LevelPixels,
  map: Homography,
  width: number,
  height: number,
): LevelPixels {
  const data = new Float32Array(width * height * 4);
  const { data: source, width: w, height: h } = from;
  const across = new Float64Array(4);
  const down = new Float64Array(4);
  const columns = new Int32Array(4);
  const least = 255 - CLEAR;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const over = map[6] * x + map[7] * y + map[8];
      const fx = (map[0] * x + map[1] * y + map[2]) / over;
      const fy = (map[3] * x + map[4] * y + map[5]) / over;
      if (!(fx >= -0.5 && fy >= -0.5 && fx <= w - 0.5 && fy <= h - 0.5)) {
        continue;
      }
      const x0 = Math.floor(fx);
      const y0 = Math.floor(fy);
      cubic(fx - x0, across);
      cubic(fy - y0, down);
      for (let i = 0; i < 4; i++) {
        columns[i] = Math.min(w - 1, Math.max(0, x0 + i - 1)) * 4;
      }
      let red = 0;
      let green = 0;
      let blue = 0;
      let clear = false;
      for (let j = 0; j < 4; j++) {
        const row = Math.min(h - 1, Math.max(0, y0 + j - 1)) * w * 4;
        for (let i = 0; i < 4; i++) {
          const k = row + columns[i];
          const weight = across[i] * down[j];
          red += source[k] * weight;
          green += source[k + 1] * weight;
          blue += source[k + 2] * weight;
          if (source[k + 3] < least) clear = true;
        }
      }
      const at = (y * width + x) * 4;
      data[at] = red;
      data[at + 1] = green;
      data[at + 2] = blue;
      data[at + 3] = clear ? 0 : 255;
    }
  }
  return { width, height, data };
}

/** The box of the other shot `map` reads for a `width` × `height` area, with room for what is found near; null past it. */
function boxRead(
  map: Homography,
  { width, height }: Size,
  there: Size,
  room: number,
): PixelBox | null {
  const points = [
    [0, 0],
    [width, 0],
    [width, height],
    [0, height],
  ].map(([x, y]) => applyH(map, x, y));
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  const x = Math.max(0, Math.floor(Math.min(...xs) - room));
  const y = Math.max(0, Math.floor(Math.min(...ys) - room));
  const right = Math.min(there.width, Math.ceil(Math.max(...xs) + room));
  const bottom = Math.min(there.height, Math.ceil(Math.max(...ys) + room));
  return right - x > 1 && bottom - y > 1
    ? { x, y, width: right - x, height: bottom - y }
    : null;
}

const grayOf = ({ data }: LevelPixels): Float32Array => {
  const out = new Float32Array(data.length / 4);
  for (let p = 0; p < out.length; p++) {
    out[p] =
      (0.299 * data[p * 4] +
        0.587 * data[p * 4 + 1] +
        0.114 * data[p * 4 + 2]) /
      255;
  }
  return out;
};

/** The pixels both have, `room` from any that one hasn't. */
function usable(
  here: LevelPixels,
  there: LevelPixels,
  hole: ArrayLike<number>,
  room: number,
): Uint8Array {
  const { width, height } = here;
  const near = new Float32Array(width * height);
  for (let p = 0; p < near.length; p++) {
    if (
      hole[p] ||
      here.data[p * 4 + 3] < 255 - CLEAR ||
      there.data[p * 4 + 3] < 255 - CLEAR
    )
      near[p] = 1;
  }
  boxBlur(near, width, height, room, 1);
  return Uint8Array.from(near, (v) => (v > 1e-4 ? 0 : 1));
}

/** Shares of the pixels round the hole, dark to light, whose levels say how the two shots' light goes together. */
const QUANTILES = [
  0.005, 0.02, 0.05, 0.15, 0.25, 0.35, 0.45, 0.55, 0.65, 0.75, 0.85, 0.95, 0.98,
  0.995,
];
/** Two of them closer than this (levels) say one thing. */
const LEVELS_APART = 4;
const STEEPEST = 4;

/** A level of the other shot as it is in this one, a channel. */
type Tone = (level: number) => number;

/**
 * How this shot's light goes with the other's, a channel each: what is as
 * dark among the pixels round the hole is the same thing. Each picture was
 * made with a curve of its own exposure, which no single number says, and
 * pairing pixel with pixel would even out what moved a little.
 */
function tonesBetween(
  here: LevelPixels,
  there: LevelPixels,
  use: Uint8Array,
): Tone[] {
  const count = use.reduce((sum, v) => sum + v, 0);
  const step = Math.max(1, Math.floor(count / 40000));
  return [0, 1, 2].map((c) => {
    const ours: number[] = [];
    const theirs: number[] = [];
    let n = 0;
    for (let p = 0; p < use.length; p++) {
      if (!use[p] || n++ % step) continue;
      ours.push(here.data[p * 4 + c]);
      theirs.push(there.data[p * 4 + c]);
    }
    if (ours.length < 50) return (level) => level;
    ours.sort((a, b) => a - b);
    theirs.sort((a, b) => a - b);
    const at = (of: number[], share: number) =>
      of[Math.floor(share * (of.length - 1))];
    const points: [number, number][] = [];
    for (const share of QUANTILES) {
      const point: [number, number] = [at(theirs, share), at(ours, share)];
      const last = points.at(-1);
      if (!last || point[0] - last[0] >= LEVELS_APART) points.push(point);
    }
    return toneThrough(points);
  });
}

/** The curve through `points`, straight between them, and past them as much lighter or darker as at the last one. */
function toneThrough(points: [number, number][]): Tone {
  const first = points[0];
  const last = points[points.length - 1];
  const limit = (slope: number) =>
    Math.min(STEEPEST, Math.max(1 / STEEPEST, slope));
  const by = ([x, y]: [number, number]) =>
    limit(Math.max(1, y) / Math.max(1, x));
  return (level) => {
    if (level <= first[0]) return first[1] + (level - first[0]) * by(first);
    for (let k = 1; k < points.length; k++) {
      const [x1, y1] = points[k];
      if (level > x1) continue;
      const [x0, y0] = points[k - 1];
      return y0 + ((level - x0) * (y1 - y0)) / (x1 - x0);
    }
    return last[1] + (level - last[0]) * by(last);
  };
}

/** How far apart the two are round the hole, in levels, and how alike in what they show (a correlation; 1 where there is nothing to see). */
function apart(
  here: LevelPixels,
  there: LevelPixels,
  use: Uint8Array,
): { levels: number; alike: number } {
  let n = 0;
  let sum = 0;
  let [a, b, aa, bb, ab] = [0, 0, 0, 0, 0];
  for (let p = 0; p < use.length; p++) {
    if (!use[p]) continue;
    n++;
    let most = 0;
    let one = 0;
    let other = 0;
    for (let c = 0; c < 3; c++) {
      const x = here.data[p * 4 + c];
      const y = there.data[p * 4 + c];
      most = Math.max(most, Math.abs(x - y));
      one += x / 3;
      other += y / 3;
    }
    sum += Math.min(APART, most);
    a += one;
    b += other;
    aa += one * one;
    bb += other * other;
    ab += one * other;
  }
  if (!n) return { levels: APART, alike: 1 };
  const va = aa / n - (a / n) ** 2;
  const vb = bb / n - (b / n) ** 2;
  return {
    levels: sum / n,
    alike:
      Math.sqrt(Math.max(va, vb)) < SEEN
        ? 1
        : (ab / n - (a / n) * (b / n)) / Math.sqrt(Math.max(1e-6, va * vb)),
  };
}

/** What another shot shows at an area, its light as this one's, and how well it fits round the hole. */
type Found = { pixels: LevelPixels; levels: number; alike: number };

/** What is laid in: the hole and a rim of what is round it, at `box` of the area. */
type Inner = {
  box: PixelBox;
  around: LevelPixels;
  hole: Uint8Array;
  unseen: Uint8Array;
};

/** How wide the rim is, in pixels and of the hole's longer side. */
const RIM = 16;
const RIM_SHARE = 0.06;

function innerOf({ around, hole, unseen = hole }: PlaceToFill): Inner | null {
  const { width, height, data } = around;
  const bounds = boundsOf(hole, width, height);
  if (!bounds) return null;
  const rim = Math.max(
    RIM,
    Math.ceil(Math.max(bounds.width, bounds.height) * RIM_SHARE),
  );
  const box = clipBox(
    {
      x: bounds.x - rim,
      y: bounds.y - rim,
      width: bounds.width + 2 * rim,
      height: bounds.height + 2 * rim,
    },
    width,
    height,
  ) as PixelBox;
  const out = {
    box,
    around: {
      width: box.width,
      height: box.height,
      data: new Float32Array(box.width * box.height * 4),
    },
    hole: new Uint8Array(box.width * box.height),
    unseen: new Uint8Array(box.width * box.height),
  };
  for (let y = 0; y < box.height; y++) {
    const from = (y + box.y) * width + box.x;
    const to = from + box.width;
    out.around.data.set(data.subarray(from * 4, to * 4), y * box.width * 4);
    out.hole.set(hole.subarray(from, to), y * box.width);
    out.unseen.set(unseen.subarray(from, to), y * box.width);
  }
  return out;
}

/** What `there` shows where `map` says at the `inner` of the area, laid right by what is round the hole. */
async function laidRight(
  { around, hole, unseen = hole }: PlaceToFill,
  inner: Inner,
  there: OtherShot,
  map: Homography,
  check: () => void,
): Promise<Found | null> {
  const { width, height } = around;
  const room = 8 + Math.round(Math.max(width, height) / 50);
  const box = boxRead(map, around, there, room);
  if (!box) return null;
  // A shot much larger than this is read smaller, or its detail would flicker.
  const [x0, y0] = applyH(map, 0, 0);
  const [x1, y1] = applyH(map, width, height);
  const larger = Math.max(
    1,
    Math.hypot(x1 - x0, y1 - y0) / Math.hypot(width, height),
  );
  const by = larger > 1.25 ? 1 / larger : 1;
  const w = Math.max(2, Math.round(box.width * by));
  const h = Math.max(2, Math.round(box.height * by));
  const part = await there.read(box, w, h);
  check();
  const toPart = through(
    sized(w / box.width, h / box.height),
    moved(-box.x, -box.y),
    map,
  );
  const small = Math.min(1, NEAR_SIDE / Math.max(width, height));
  const sw = Math.max(1, Math.round(width * small));
  const sh = Math.max(1, Math.round(height * small));
  const up = sized(width / sw, height / sh);
  const less = (from: LevelPixels) =>
    small === 1 ? from : readThrough(blurredFor(from, small), up, sw, sh);
  const here = less(around);
  const soft = small === 1 ? part : blurredFor(part, small);
  const seen = readThrough(soft, through(toPart, up), sw, sh);
  const holeSmall = new Uint8Array(sw * sh);
  for (let y = 0; y < height; y++) {
    const row = Math.min(sh - 1, Math.floor(((y + 0.5) * sh) / height)) * sw;
    for (let x = 0; x < width; x++) {
      if (!unseen[y * width + x]) continue;
      holeSmall[row + Math.min(sw - 1, Math.floor(((x + 0.5) * sw) / width))] =
        1;
    }
  }
  const use = usable(here, seen, holeSmall, 3);
  const warp = alignWhere(grayOf(here), grayOf(seen), use, sw, sh);
  check();
  const down = sized(sw / width, sh / height);
  const pixels = readThrough(
    part,
    through(toPart, up, ofWarp(warp), down, moved(inner.box.x, inner.box.y)),
    inner.box.width,
    inner.box.height,
  );
  check();
  const tones = tonesBetween(here, seen, use);
  for (let i = 0; i < pixels.data.length; i++) {
    if (i % 4 < 3) pixels.data[i] = tones[i % 4](pixels.data[i]);
  }
  const round = usable(inner.around, pixels, inner.unseen, 2);
  const { levels, alike } = apart(inner.around, pixels, round);
  return { pixels, levels, alike };
}

/** Levels softened as much as making them `small` as large asks for. */
function blurredFor(from: LevelPixels, small: number): LevelPixels {
  const data = from.data.slice();
  boxBlur(data, from.width, from.height, Math.max(0, (1 / small - 1) / 2), 4);
  return { ...from, data };
}

/**
 * Bends `over` to meet `around` at the hole's edge, and lays it in the
 * hole where it is there; what it left of the hole comes back. What is
 * apart at the edge is softened first: the grain of both shots there would
 * run into the hole as streaks.
 */
function bentInto(
  around: LevelPixels,
  over: LevelPixels,
  hole: Uint8Array,
  unseen: Uint8Array,
): number {
  const { width, height } = around;
  const count = width * height;
  const use = new Float32Array(count);
  const difference = new Float32Array(count * 3);
  for (let p = 0; p < count; p++) {
    if (
      unseen[p] ||
      around.data[p * 4 + 3] < 255 - CLEAR ||
      over.data[p * 4 + 3] < 255 - CLEAR
    )
      continue;
    use[p] = 1;
    for (let c = 0; c < 3; c++) {
      const d = around.data[p * 4 + c] - over.data[p * 4 + c];
      difference[p * 3 + c] = Math.min(APART, Math.max(-APART, d));
    }
  }
  const known = Uint8Array.from(use);
  const soft = Math.max(2, Math.min(width, height) / 300);
  boxBlur(use, width, height, soft, 1);
  boxBlur(difference, width, height, soft, 3);
  for (let p = 0; p < count; p++) {
    if (!known[p]) continue;
    for (let c = 0; c < 3; c++) difference[p * 3 + c] /= use[p];
  }
  solveMembrane(difference, known, width, height, 3);
  let left = 0;
  for (let p = 0; p < count; p++) {
    if (!hole[p]) continue;
    if (over.data[p * 4 + 3] < 255 - CLEAR) {
      left++;
      continue;
    }
    for (let c = 0; c < 3; c++) {
      around.data[p * 4 + c] = over.data[p * 4 + c] + difference[p * 3 + c];
    }
    around.data[p * 4 + 3] = 255;
    hole[p] = 0;
    unseen[p] = 0;
  }
  return left;
}

/**
 * The hole filled from whichever of `shots` fits best round it, and what
 * that doesn't reach from the next. Comes back as `around` with the hole
 * filled. Refused (with what to do) where none shows the place.
 */
export async function filledFromPhotos(
  place: PlaceToFill,
  shots: readonly PlacedShot[],
  check: () => void = () => {},
): Promise<LevelPixels> {
  if (!shots.length) throw new Error(NO_PHOTO);
  const inner = innerOf(place);
  if (!inner) return place.around;
  const found: Found[] = [];
  const to = moved(place.area.x, place.area.y);
  for (const { shot, maps } of shots) {
    for (const map of maps) {
      const one = await laidRight(place, inner, shot, through(map, to), check);
      if (one && one.alike > ALIKE) found.push(one);
      if (one && one.alike > SURE) break;
    }
  }
  if (!found.length) throw new Error(NOT_THERE);
  found.sort((a, b) => a.levels - b.levels);
  const { around: made, hole, unseen } = inner;
  const all = hole.reduce((sum, v) => sum + v, 0);
  let left = all;
  for (const { pixels } of found) {
    if (left) left = bentInto(made, pixels, hole, unseen);
    check();
  }
  if (left > all * MISSING) throw new Error(NOT_ALL_THERE);
  if (left) runOn(made, hole, unseen);
  return laidBack(place, inner);
}

/** A sliver at the other shot's edge runs on from what is beside it. */
function runOn(made: LevelPixels, hole: Uint8Array, unseen: Uint8Array) {
  const rest = new Float32Array(hole.length * 3);
  for (let p = 0; p < hole.length; p++) {
    for (let c = 0; c < 3; c++) rest[p * 3 + c] = made.data[p * 4 + c];
  }
  const known = unseen.map((v) => 1 - v);
  solveMembrane(rest, known, made.width, made.height, 3);
  for (let p = 0; p < hole.length; p++) {
    if (!hole[p]) continue;
    for (let c = 0; c < 3; c++) made.data[p * 4 + c] = rest[p * 3 + c];
    made.data[p * 4 + 3] = 255;
  }
}

/** The area with what was filled of it. */
function laidBack({ around }: PlaceToFill, inner: Inner): LevelPixels {
  const data = around.data.slice();
  const { x, y, width, height } = inner.box;
  for (let row = 0; row < height; row++) {
    data.set(
      inner.around.data.subarray(row * width * 4, (row + 1) * width * 4),
      ((row + y) * around.width + x) * 4,
    );
  }
  return { ...around, data };
}
