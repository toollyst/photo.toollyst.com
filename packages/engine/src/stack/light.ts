import { toLinearSigned, toSrgbSigned } from '../core/color/color-space';
import { type Warp, warpLayer } from './align';

/*
 * Merge photos' "HDR (keeps the light)": the light of a scene shot at
 * several exposures, put back together. Each shot's light is made linear
 * and multiplied to the reference's exposure (a channel each, measured
 * where both shots see the same light), then averaged by how much of it
 * each shot knows: nothing where it is clipped, little where it is dark.
 * What no shot kept is the darkest one's. Nothing is cut at white. Here:
 * the measuring, the numbers each shot is merged by, and the merge of a
 * pixel as the GPU works it out (`layers/stack/light-gpu.ts`). Pure.
 */

type Triple = [number, number, number];

/** A shot at a small size, to measure. */
export type LightShot = {
  /** RGBA floats, sRGB encoded and going on past 1, row by row. */
  data: Float32Array;
  /** The linear light each channel is clipped at. */
  white: Triple;
  /** Linear camera data (a RAW's), not a finished picture (a JPEG's tone curve in it). */
  camera: boolean;
  /** Lines it up with the reference, at this size; null: as it is. */
  warp: Warp | null;
};

/** How the shots are merged. */
export type LightPlan = {
  /** The shots to merge, the one that holds the most light first; one never related to the others is left out. */
  order: number[];
  /** Each shot's `LIGHT_NUMBERS`, by its place in the shots given. */
  numbers: Float32Array[];
};

/**
 * What a shot is merged by: 0–2 its channels' gains to the reference's
 * light, 3–5 where they clip, 6–8 where the reference's do, 9 its weight
 * for how much it was exposed, 10–11 the share of its white its trust ends
 * between, 12 whether it is a finished picture, 13 whether it has to agree
 * with the reference (the reference: with the others), 14–16 the
 * reference's 10–12, 17–19 how many times its white the darker shots say
 * its channels' last levels are (`lastLevels`).
 */
export const LIGHT_NUMBERS = 20;

/**
 * Between which shares of its white a shot's trust ends: camera data's
 * slowly, where a sensor bends; a finished picture's between its last two
 * levels, for the reference keeps its look up to 254.
 */
const TRUST = { camera: [0.75, 0.95], picture: [0.9915, 0.9995] } as const;
export const trustOf = (camera: boolean) =>
  camera ? TRUST.camera : TRUST.picture;

/**
 * Past how many times its white the darker shots must say a finished
 * picture's light is for it to be clipped whatever it shows (the ringing
 * round a JPEG's blown sky): all of it, from none. The reference's
 * counts from its last levels (`lastLevels`).
 */
export const PAST = [1.15, 1.6] as const;

/** Light so near black, in shares of white, that a shot hardly knows it: from none to all. */
export const DARK = [0.0005, 0.004] as const;
/** What a shot counts for in the dark, all the same. */
export const DARK_LEFT = 1e-4;

/** The least the first shot's light weighs: any shot that knows better takes over. */
export const LEAST_WEIGHT = 1e-20;

/** How far a shot may be from the reference to count beside it, in the reference's 8-bit rounding. */
export const APART = 1;

/** The least light a channel is measured at, in shares of white. */
const LEAST = 0.002;

const linearOf = (data: Float32Array): Float32Array => data.map(toLinearSigned);

type Lined = {
  light: Float32Array;
  covered: Uint8Array;
  white: Triple;
  camera: boolean;
};

const mostOf = (light: Float32Array, at: number, white: Triple) =>
  Math.max(
    light[at] / white[0],
    light[at + 1] / white[1],
    light[at + 2] / white[2],
  );

/** The median of `values` by `weights`, then the mean of what lies near it (halves of a level even out). */
function middle(values: Float32Array, weights: Float32Array): number {
  const order = values.map((_, i) => i).sort((a, b) => values[a] - values[b]);
  const all = weights.reduce((a, b) => a + b, 0);
  let sum = 0;
  let median = 0;
  for (const i of order) {
    sum += weights[i];
    median = values[i];
    if (sum >= all / 2) break;
  }
  let near = 0;
  let total = 0;
  for (let i = 0; i < values.length; i++) {
    if (Math.abs(values[i] - median) > 0.03) continue;
    near += values[i] * weights[i];
    total += weights[i];
  }
  return near / total;
}

/**
 * How many times `b`'s light `a`'s is, a channel each, where both know
 * it: the brighter light weighs most, for it is known best and is where
 * one shot hands over to the other. Null when they share too little.
 */
function gainsBetween(a: Lined, b: Lined, width: number): Triple | null {
  const count = a.covered.length;
  // Plenty to measure by, spread over the picture (a step no row repeats).
  let step = Math.max(1, Math.floor(count / 60000));
  if (step > 1) while (width % step === 0) step++;
  const endA = trustOf(a.camera)[0];
  const endB = trustOf(b.camera)[0];
  const gains: (number | null)[] = [0, 1, 2].map((c) => {
    const logs: number[] = [];
    const weights: number[] = [];
    for (let p = 0; p < count; p += step) {
      if (!a.covered[p] || !b.covered[p]) continue;
      const at = p * 3;
      const ta = a.light[at + c] / a.white[c];
      const tb = b.light[at + c] / b.white[c];
      if (!(ta > LEAST && tb > LEAST)) continue;
      if (mostOf(a.light, at, a.white) > endA) continue;
      if (mostOf(b.light, at, b.white) > endB) continue;
      logs.push(Math.log(a.light[at + c] / b.light[at + c]));
      weights.push(Math.max(ta, tb) ** 4);
    }
    return logs.length >= Math.min(64, Math.max(4, count / step / 100))
      ? middle(Float32Array.from(logs), Float32Array.from(weights))
      : null;
  });
  const known = gains.filter((gain) => gain !== null);
  if (!known.length) return null;
  // A channel the scene has no light in goes with the others.
  const mean = known.reduce((sum, gain) => sum + gain, 0) / known.length;
  return gains.map((gain) => Math.exp(gain ?? mean)) as Triple;
}

/** The last levels before white, encoded, and the fewest pixels at them to measure by. */
const LAST = { from: 252.5 / 255, to: 254.5 / 255, least: 8 } as const;

/**
 * How many times white the darker shots say each channel's last levels
 * before it are: 1 where its values are the light, more where a camera's
 * tone curve lies flat before white. The lower quarter of what they say:
 * ringing round a blown sky only ever says more.
 */
function lastLevels(
  data: Float32Array,
  shots: readonly Lined[],
  gains: readonly (Triple | null)[],
): Triple {
  const most: Triple = [1, 1, 1];
  for (const [k, gain] of gains.entries()) {
    if (!k || !gain) continue;
    const { light, covered, white, camera } = shots[k];
    const [end] = trustOf(camera);
    const says: number[][] = [[], [], []];
    for (let p = 0; p < covered.length; p++) {
      if (!covered[p] || mostOf(light, p * 3, white) > end) continue;
      for (let c = 0; c < 3; c++) {
        const level = data[p * 4 + c];
        if (level < LAST.from || level > LAST.to) continue;
        says[c].push(light[p * 3 + c] * gain[c]);
      }
    }
    for (const [c, said] of says.entries()) {
      if (said.length < LAST.least) continue;
      said.sort((a, b) => a - b);
      most[c] = Math.max(most[c], said[Math.floor(said.length / 4)]);
    }
  }
  return most;
}

const times = (a: Triple, b: Triple): Triple => [
  a[0] * b[0],
  a[1] * b[1],
  a[2] * b[2],
];
const meanOf = (a: Triple) => (a[0] + a[1] + a[2]) / 3;

/**
 * How `shots` (small copies `width` × `height`, the first the reference)
 * are merged: each related to the reference, or, where they share no
 * light, to one already related.
 */
export function lightPlan(
  shots: LightShot[],
  width: number,
  height: number,
): LightPlan {
  const lined = shots.map(({ data, white, camera, warp }): Lined => {
    const rgb = new Float32Array(width * height * 3);
    for (let p = 0; p < width * height; p++) {
      rgb[p * 3] = data[p * 4];
      rgb[p * 3 + 1] = data[p * 4 + 1];
      rgb[p * 3 + 2] = data[p * 4 + 2];
    }
    const image = { width, height, channels: 3, data: rgb };
    const made = warp
      ? warpLayer(image, warp)
      : { image, covered: new Uint8Array(width * height).fill(1) };
    return {
      light: linearOf(made.image.data),
      covered: made.covered,
      white,
      camera,
    };
  });
  const gains: (Triple | null)[] = shots.map((_, k) => (k ? null : [1, 1, 1]));
  // The reference first, then those related to it, until nothing is found.
  const known = [0];
  for (const from of known) {
    for (const [k, gain] of gains.entries()) {
      if (gain) continue;
      const between = gainsBetween(lined[from], lined[k], width);
      if (!between) continue;
      gains[k] = times(gains[from] as Triple, between);
      known.push(k);
    }
  }
  /** The most light a shot holds, in the reference's. */
  const holds = gains.map((gain, k) =>
    gain ? meanOf(times(gain, shots[k].white)) : 0,
  );
  const [reference] = shots;
  const allCamera = shots.every(({ camera }) => camera);
  const last = reference.camera
    ? [1, 1, 1]
    : lastLevels(reference.data, lined, gains);
  return {
    order: known.sort((a, b) => holds[b] - holds[a] || a - b),
    numbers: shots.map(({ white, camera }, k) =>
      Float32Array.from([
        ...(gains[k] ?? [0, 0, 0]),
        ...white,
        ...reference.white,
        holds[k] ? (holds[0] / holds[k]) ** 2 : 0,
        ...trustOf(camera),
        camera ? 0 : 1,
        (k ? camera && reference.camera : allCamera) ? 0 : 1,
        ...trustOf(reference.camera),
        reference.camera ? 0 : 1,
        ...last,
      ]),
    ),
  };
}

const smooth = (from: number, to: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** 1 − `smooth`: from all to none. */
const ends = (from: number, to: number, v: number) => 1 - smooth(from, to, v);

/** Half an 8-bit level at a light, in light. */
const rounding = (light: number, encoded: number) =>
  Math.max(0, light) * ((2.4 * 0.5) / 255 / (Math.max(0, encoded) + 0.055)) +
  0.00015;

/**
 * How far each channel of `light` is trusted with `white` where it clips:
 * of camera data all three alike (one clipped, its color is gone), of a
 * finished picture each by itself (it was clipped after it was made).
 */
function trusted(
  light: readonly number[],
  white: readonly number[],
  camera: boolean,
  from: number,
  to: number,
): number[] {
  const shares = light.map((v, c) => v / white[c]);
  const top = Math.max(...shares);
  return shares.map((share) => ends(from, to, camera ? top : share));
}

/**
 * A shot's pixel added to what the shots that hold more light made of it
 * (`sum`: their light, averaged, and its weight; 0: none yet), as the GPU
 * pass does: the average moved toward the shot by its share. The first is
 * taken as it is: what none kept is its. `shot` and `reference` are
 * encoded; `isReference`: the shot is the reference.
 */
export function lightAdded(
  sum: readonly number[],
  shot: readonly number[],
  reference: readonly number[],
  n: Float32Array,
  isReference: boolean,
): number[] {
  const own = shot.map(toLinearSigned);
  const light = own.map((v, c) => v * n[c]);
  const white = [n[3], n[4], n[5]];
  const camera = n[12] < 0.5;
  const trust = trusted(own, white, camera, n[10], n[11]);
  const dark = Math.max(
    DARK_LEFT,
    smooth(DARK[0], DARK[1], Math.max(...own.map((v, c) => v / white[c]))),
  );
  const weight = n[9] * dark;
  const known = camera ? weight * trust[0] : weight;
  if (sum[3] === 0) return [...light, Math.max(known, LEAST_WEIGHT)];
  const its = reference.map(toLinearSigned);
  const itsWhite = [n[6], n[7], n[8]];
  const itsTrust = trusted(its, itsWhite, n[16] < 0.5, n[14], n[15]);
  const last = [n[17], n[18], n[19]];
  const moved = light.map((v, c) => {
    // Darker shots say it is past this one's white, whatever it shows.
    const t = camera
      ? trust[c]
      : trust[c] *
        ends(
          PAST[0],
          PAST[1],
          sum[c] / (n[c] * white[c] * (isReference ? last[c] : 1)),
        );
    let share = (weight * t) / (weight * t + sum[3]);
    if (n[13]) {
      const by = isReference ? sum[c] : v;
      const apart = (by - its[c]) / (APART * rounding(its[c], reference[c]));
      const agrees = Math.exp(-apart * apart);
      share = isReference
        ? t * (1 - (1 - weight / (weight + sum[3])) * agrees)
        : share *
          (1 -
            itsTrust[c] *
              ends(PAST[0], PAST[1], v / (itsWhite[c] * last[c])) *
              (1 - agrees));
    }
    return sum[c] + (v - sum[c]) * share;
  });
  return [...moved, sum[3] + known];
}

/** The light a pixel's shots made (`lightAdded`), encoded. */
export const lightOut = (sum: readonly number[]) =>
  sum.slice(0, 3).map(toSrgbSigned);
