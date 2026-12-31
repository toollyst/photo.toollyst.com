import { boxBlur } from '../core/pixels/box-blur';

/*
 * Photoshop's Red Eye tool and Lightroom's Pet Eye: the red a flash leaves
 * in people's pupils, or the shine (green, yellow, blue or white) it leaves
 * in an animal's, found as round spots in an area (a face, or both eyes)
 * and turned back to a dark pupil. Each spot is a joined patch of strongly
 * red (or, for a pet, bright) pixels about as wide as tall that fills most
 * of its box; it is grown by `pupil`. Red is taken down to the green and
 * blue there, keeping the highlight, then darkened by `darken`; a pet's
 * shine has nothing of the pupil left in it, so it is filled dark, with a
 * catchlight put back when asked. Straight RGBA levels (0–255), changed
 * in place: bytes, or floats that are not rounded (the GPU engine's).
 * Finding (`findPupils`, on two bits a pixel) and painting (`paintEyes`, on
 * the box round each eye) are apart, so the GPU engine reads no more of a
 * picture than they need: found again on a cut-out part, a piece of red
 * clothes would be a pupil. Pure.
 */

export type RedEyeSettings = {
  /** 1–100: how far past the spot the fix reaches, % of its size. */
  pupil: number;
  /** 0–100: how dark the pupil turns. */
  darken: number;
  /** A person's red eye (the default), or a pet's eye-shine. */
  kind?: 'red' | 'pet';
  /** A pet's eye: a small light put back high on the pupil's left. */
  catchlight?: boolean;
};

export const lightOf = (r: number, g: number, b: number) =>
  0.3 * r + 0.59 * g + 0.11 * b;

/**
 * What a spot takes: a person's red at least `red` levels and `over`
 * times the green and blue's; a pet's shine over a light of at least
 * `shine`; a patch starts at a pixel this much the spot (0–1) and grows
 * over those at least `grow`. What the GPU engine looks for first
 * (`layers/red-eye/gpu.ts`).
 */
export const SPOT_LEAST = {
  red: 70,
  over: 1.6,
  shine: 110,
  start: 0.35,
  grow: 0.2,
} as const;

/** The widest a pupil is, of the picture's short side. */
const PUPIL_MOST = 0.12;

/**
 * How much a pixel is a pet's eye-shine, 0–1: well over the area's middle
 * light (its fur, its iris), and bright enough to be a flash's.
 */
const shineOf = (middle: number) => (r: number, g: number, b: number) => {
  const light = lightOf(r, g, b);
  const floor = Math.max(SPOT_LEAST.shine, middle + 40);
  return Math.min(1, Math.max(0, (light - floor) / 70));
};

/** How red a pixel is, 0–1: red well over green and blue, and bright enough to be a flash. */
function redness(r: number, g: number, b: number): number {
  const rest = (g + b) / 2;
  if (r < SPOT_LEAST.red || r < rest * SPOT_LEAST.over) return 0;
  return Math.min(1, (r - rest) / Math.max(1, r) / 0.6);
}

type Box = { x: number; y: number; width: number; height: number };

/** RGBA levels, 0–255: bytes, or floats. */
type Levels = Uint8ClampedArray | Float32Array;

/** The whole pixels of `area` (pixels) inside a `width` × `height` picture. */
export function redEyeBounds(width: number, height: number, area: Box): Box {
  const x = Math.max(0, Math.floor(area.x));
  const y = Math.max(0, Math.floor(area.y));
  return {
    x,
    y,
    width: Math.max(0, Math.min(width, Math.ceil(area.x + area.width)) - x),
    height: Math.max(0, Math.min(height, Math.ceil(area.y + area.height)) - y),
  };
}

/** Fixes the red eyes in `area` (pixels); how many it found. */
export function fixRedEye(
  data: Levels,
  width: number,
  height: number,
  area: Box,
  settings: RedEyeSettings,
): number {
  return fixRedEyeIn(
    data,
    width,
    redEyeBounds(width, height, area),
    Math.min(width, height),
    settings,
  );
}

/** How much a pixel is a spot, 0–1: `middle` is the area's middle light, which a pet's shine stands out from. */
const spotOf = (kind: 'red' | 'pet', middle: number) =>
  kind === 'pet' ? shineOf(middle) : redness;

/** A pixel's part in a spot, by its levels: 2 may start a patch, 1 may grow one, 0 neither. */
export function markOf(kind: 'red' | 'pet', middle: number) {
  const spot = spotOf(kind, middle);
  return (r: number, g: number, b: number): 0 | 1 | 2 => {
    const how = Math.fround(spot(r, g, b));
    if (how >= SPOT_LEAST.start) return 2;
    return how >= SPOT_LEAST.grow ? 1 : 0;
  };
}

/**
 * Each pixel's part in a spot (`markOf`) in a box whose corner is at (`x`,
 * `y`) in the area: two bits a pixel, sixteen to a word, the first in its
 * lowest, `stride` words to a row.
 */
export type SpotMarks = Box & { words: Uint32Array; stride: number };

/** A pupil found, in the area's own pixels. */
export type Pupil = {
  cx: number;
  cy: number;
  /** How far round its middle the fix reaches, the last `grow` of it fading out. */
  reach: number;
  grow: number;
  /** Its patch row by row: a row, its first pixel and one past its last, in turn. */
  runs: number[];
};

/** Every other bit: the lower of each pixel's two. */
const LOWER = 0x55555555;

/**
 * The pupils among `marks`: joined patches of pixels that may grow one,
 * with one that may start it, kept when round and solid enough to be a
 * pupil, in the order their first starting pixel comes. Joined by their
 * rows' runs, so a picture all but clear of spots costs its words alone.
 */
export function findPupils(
  { x: left, y: top, width, height, words, stride }: SpotMarks,
  shortSide: number,
  { pupil }: Pick<RedEyeSettings, 'pupil'>,
): Pupil[] {
  // Runs of marked pixels: row, first, one past the last; the run each is
  // joined to; whether one of its pixels may start a patch.
  const runs: number[] = [];
  const joined: number[] = [];
  const starts: boolean[] = [];
  const root = (i: number) => {
    let at = i;
    while (joined[at] !== at) {
      joined[at] = joined[joined[at]];
      at = joined[at];
    }
    return at;
  };
  let above = 0;
  for (let y = 0; y < height; y++) {
    const first = joined.length;
    let from = -1;
    let start = false;
    let next = above;
    const close = (to: number) => {
      const run = joined.length;
      joined.push(run);
      starts.push(start);
      runs.push(y, from, to);
      // The runs of the row above it touches; the last may touch the next too.
      while (next < first && runs[next * 3 + 2] <= from) next++;
      for (let i = next; i < first && runs[i * 3 + 1] < to; i++) {
        const [a, b] = [root(i), root(run)];
        joined[Math.max(a, b)] = Math.min(a, b);
      }
      from = -1;
      start = false;
    };
    for (let k = 0; k < stride; k++) {
      const word = words[y * stride + k];
      const marked = (word | (word >>> 1)) & LOWER;
      if (!marked) {
        if (from >= 0) close(k * 16);
        continue;
      }
      if (marked === LOWER) {
        if (from < 0) from = k * 16;
        start ||= Boolean((word >>> 1) & LOWER);
        continue;
      }
      for (let i = 0; i < 16; i++) {
        const mark = (word >>> (i * 2)) & 3;
        if (mark) {
          if (from < 0) from = k * 16 + i;
          start ||= mark === 2;
        } else if (from >= 0) close(k * 16 + i);
      }
    }
    if (from >= 0) close(width);
    above = first;
  }

  // Each patch with a start, its box and how many pixels it has.
  type Patch = { box: number[]; count: number; found: boolean };
  const patches = new Map<number, Patch>();
  const order: Patch[] = [];
  for (let run = 0; run < joined.length; run++) {
    const key = root(run);
    let patch = patches.get(key);
    if (!patch) {
      patch = { box: [width, height, 0, 0], count: 0, found: false };
      patches.set(key, patch);
    }
    const [y, from, to] = [runs[run * 3], runs[run * 3 + 1], runs[run * 3 + 2]];
    const { box } = patch;
    box[0] = Math.min(box[0], from);
    box[1] = Math.min(box[1], y);
    box[2] = Math.max(box[2], to);
    box[3] = Math.max(box[3], y + 1);
    patch.count += to - from;
    if (starts[run] && !patch.found) {
      patch.found = true;
      order.push(patch);
    }
  }
  const pupils = new Map<Patch, Pupil>();
  for (const patch of order) {
    const [x0, y0, x1, y1] = patch.box;
    const wide = x1 - x0;
    const tall = y1 - y0;
    const side = Math.max(wide, tall);
    const round = side / Math.min(wide, tall) <= 2;
    const solid = patch.count / (wide * tall) >= 0.45;
    // A pupil is small next to the picture, and more than a speck.
    const sized = patch.count >= 6 && side <= shortSide * PUPIL_MOST;
    if (!round || !solid || !sized) continue;
    // Grown to the pupil's soft edge.
    const grow = Math.max(1, (side * pupil) / 100 / 2);
    pupils.set(patch, {
      cx: left + x0 + wide / 2,
      cy: top + y0 + tall / 2,
      reach: side / 2 + grow,
      grow,
      runs: [],
    });
  }
  if (pupils.size) {
    for (let run = 0; run < joined.length; run++) {
      const patch = patches.get(root(run));
      const found = patch && pupils.get(patch);
      found?.runs.push(
        top + runs[run * 3],
        left + runs[run * 3 + 1],
        left + runs[run * 3 + 2],
      );
    }
  }
  return [...pupils.values()];
}

/** Eyes whose fixes meet, and the box of the area (its own pixels) they are all in: nothing past it reads or changes. */
export type Eyes = { box: Box; pupils: Pupil[] };

/** A pet's catchlight in a pupil: high on its left, a fifth of its size. */
const catchlightOf = ({ cx, cy, reach }: Pupil) => ({
  radius: Math.max(1, reach * 0.2),
  lx: cx - reach * 0.35,
  ly: cy - reach * 0.35,
});

/** The box a pupil's fix changes, two pixels more round it: its soft edge's blur, and none of it at the box's own edge. */
function boxOfFix(pupil: Pupil): [number, number, number, number] {
  const { cx, cy, reach } = pupil;
  const { radius, lx, ly } = catchlightOf(pupil);
  const past = radius + 1;
  return [
    Math.floor(Math.min(cx - reach, lx - past)) - 2,
    Math.floor(Math.min(cy - reach, ly - past)) - 2,
    Math.ceil(Math.max(cx + reach, lx + past)) + 2,
    Math.ceil(Math.max(cy + reach, ly + past)) + 2,
  ];
}

/**
 * The pupils of a `width` × `height` area by the boxes their fixes need,
 * no two boxes meeting: those that would are one.
 */
export function eyesOf(pupils: Pupil[], width: number, height: number): Eyes[] {
  let eyes = pupils.map((pupil) => ({ at: boxOfFix(pupil), pupils: [pupil] }));
  for (let before = Number.POSITIVE_INFINITY; eyes.length < before; ) {
    before = eyes.length;
    eyes.sort((a, b) => a.at[1] - b.at[1]);
    const kept: typeof eyes = [];
    for (let i = 0; i < eyes.length; i++) {
      const one = eyes[i];
      if (!one.pupils.length) continue;
      for (let j = i + 1; j < eyes.length; j++) {
        const next = eyes[j];
        if (next.at[1] >= one.at[3]) break;
        if (!next.pupils.length) continue;
        if (next.at[0] >= one.at[2] || next.at[2] <= one.at[0]) continue;
        one.at = [
          Math.min(one.at[0], next.at[0]),
          one.at[1],
          Math.max(one.at[2], next.at[2]),
          Math.max(one.at[3], next.at[3]),
        ];
        one.pupils.push(...next.pupils);
        next.pupils = [];
      }
      kept.push(one);
    }
    eyes = kept;
  }
  // As found: a catchlight is laid over the one before it.
  const found = new Map(pupils.map((pupil, i) => [pupil, i]));
  const place = (pupil: Pupil) => found.get(pupil) as number;
  return eyes.map(({ at: [x0, y0, x1, y1], pupils: own }) => {
    const x = Math.max(0, x0);
    const y = Math.max(0, y0);
    return {
      box: {
        x,
        y,
        width: Math.min(width, x1) - x,
        height: Math.min(height, y1) - y,
      },
      pupils: own.sort((a, b) => place(a) - place(b)),
    };
  });
}

/**
 * Paints the pupils of `eyes` dark in `data`, rows `width` pixels long,
 * where the area's own corner is at (`x0`, `y0`) (before `data`'s first
 * pixel when it holds `eyes.box` alone). `middle` is the area's middle
 * light (`markOf`).
 */
export function paintEyes(
  data: Levels,
  width: number,
  [x0, y0]: readonly [number, number],
  { box, pupils }: Eyes,
  middle: number,
  { darken, kind = 'red', catchlight = false }: RedEyeSettings,
) {
  const pet = kind === 'pet';
  const { width: w, height: h } = box;
  /** Where a pixel of the box is in `data`. */
  const at = (x: number, y: number) =>
    ((y + box.y + y0) * width + x + box.x + x0) * 4;
  // `red` is how much each pixel is the spot: red, or a pet's shine.
  const spot = spotOf(kind, middle);
  const red = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = at(x, y);
      red[y * w + x] = spot(data[p], data[p + 1], data[p + 2]);
    }
  }
  const keep = new Float32Array(w * h);
  for (const { cx, cy, reach, grow, runs } of pupils) {
    for (let i = 0; i < runs.length; i += 3) {
      const row = (runs[i] - box.y) * w - box.x;
      for (let p = row + runs[i + 1]; p < row + runs[i + 2]; p++) {
        keep[p] = Math.max(keep[p], red[p], 0.6);
      }
    }
    const bottom = Math.min(box.y + h, Math.ceil(cy + reach));
    const right = Math.min(box.x + w, Math.ceil(cx + reach));
    for (let y = Math.max(box.y, Math.floor(cy - reach)); y < bottom; y++) {
      for (let x = Math.max(box.x, Math.floor(cx - reach)); x < right; x++) {
        const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
        if (d > reach) continue;
        const q = (y - box.y) * w + x - box.x;
        keep[q] = Math.max(keep[q], red[q] * Math.min(1, (reach - d) / grow));
      }
    }
  }
  // A soft edge, never into what isn't red (the glint stays white).
  const soft = Float32Array.from(keep);
  boxBlur(soft, w, h, 0.7, 1);
  const dark = 1 - (darken / 100) * 0.8;
  // A pet's pupil: near black, as dark as asked.
  const black = 48 * (1 - darken / 100);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const q = y * w + x;
      const m =
        Math.min(1, Math.max(keep[q], soft[q])) * Math.min(1, red[q] / 0.15);
      if (m <= 0.01) continue;
      const p = at(x, y);
      const r = data[p];
      const g = data[p + 1];
      const b = data[p + 2];
      if (pet) {
        data[p] = r + (black - r) * m;
        data[p + 1] = g + (black - g) * m;
        data[p + 2] = b + (black * 1.1 - b) * m;
        continue;
      }
      // The pupil's own light: green and blue, the red taken down to them.
      const rest = ((g + b) / 2) * dark;
      data[p] = r + (rest - r) * m;
      data[p + 1] = g + (g * dark - g) * m;
      data[p + 2] = b + (b * dark - b) * m;
    }
  }
  if (!pet || !catchlight) return;
  for (const pupil of pupils) {
    // A soft white dot.
    const { radius, lx, ly } = catchlightOf(pupil);
    const bottom = Math.min(box.y + h, Math.ceil(ly + radius + 1));
    const right = Math.min(box.x + w, Math.ceil(lx + radius + 1));
    for (
      let y = Math.max(box.y, Math.floor(ly - radius - 1));
      y < bottom;
      y++
    ) {
      for (
        let x = Math.max(box.x, Math.floor(lx - radius - 1));
        x < right;
        x++
      ) {
        const d = Math.hypot(x + 0.5 - lx, y + 0.5 - ly);
        const m = Math.min(1, Math.max(0, radius + 0.5 - d));
        if (m <= 0) continue;
        const p = at(x - box.x, y - box.y);
        for (let c = 0; c < 3; c++) data[p + c] += (250 - data[p + c]) * m;
      }
    }
  }
}

/** The middle light of `bounds` of `data` (rows `width` pixels long): what a pet's shine stands out from. */
export function middleLight(data: Levels, width: number, bounds: Box): number {
  const { x: x0, y: y0, width: w, height: h } = bounds;
  const lights = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = ((y + y0) * width + x + x0) * 4;
      lights[y * w + x] = lightOf(data[p], data[p + 1], data[p + 2]);
    }
  }
  lights.sort();
  return lights[lights.length >> 1];
}

/** Each pixel's part in a spot (`markOf`) in `bounds` of `data`, rows `width` pixels long. */
export function spotMarks(
  data: Levels,
  width: number,
  bounds: Box,
  mark: ReturnType<typeof markOf>,
): SpotMarks {
  const { x: x0, y: y0, width: w, height: h } = bounds;
  const stride = Math.ceil(w / 16);
  const words = new Uint32Array(stride * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = ((y + y0) * width + x + x0) * 4;
      const own = mark(data[p], data[p + 1], data[p + 2]);
      if (own) words[y * stride + (x >> 4)] |= own << ((x & 15) * 2);
    }
  }
  return { x: 0, y: 0, width: w, height: h, words, stride };
}

/**
 * Fixes the red eyes in `bounds` (whole pixels) of `data`, rows `width`
 * pixels long; `shortSide` is the whole picture's, which a pupil is
 * small next to. `data` may hold the area alone (`bounds` at 0, 0).
 */
export function fixRedEyeIn(
  data: Levels,
  width: number,
  bounds: Box,
  shortSide: number,
  settings: RedEyeSettings,
): number {
  if (bounds.width < 2 || bounds.height < 2) return 0;
  const { kind = 'red' } = settings;
  const middle = kind === 'pet' ? middleLight(data, width, bounds) : 0;
  const marks = spotMarks(data, width, bounds, markOf(kind, middle));
  const pupils = findPupils(marks, shortSide, settings);
  for (const eyes of eyesOf(pupils, bounds.width, bounds.height)) {
    paintEyes(data, width, [bounds.x, bounds.y], eyes, middle, settings);
  }
  return pupils.length;
}
