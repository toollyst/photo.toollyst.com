import { timeRuns } from './bench-timing';
import { bytesHash } from './golden';
import { gpuDevice } from './gpu/device';
import { runPixelPass } from './gpu/pass';
import {
  closePicture,
  floatsOf,
  newPicture,
  type Picture,
  pictureOfFloats,
} from './gpu/picture';
import { medianPass, rankPicture } from './gpu/rank';
import { histogramRank, SWEEP, type Sweep } from './gpu/rank-histogram';

/*
 * Worker only. The rank filter (`gpu/rank.ts`) held to the values of each
 * window put in order on the CPU, and timed (E-19): what gpu-rank.spec.ts
 * runs by name (`bench-gates.ts`). A rank is counted in steps, sixteen a
 * level, so the CPU's answer is a step too (`rankedSteps`).
 */

/** Steps of a value 1, as the filter counts them. */
const STEPS = 255 * 16;

/** An even number from 0 to 1 for a place, always the same. */
function noise(x: number, y: number, salt: number): number {
  let h = Math.imul(x, 0x9e3779b1) ^ Math.imul(y, 0x85ebca77) ^ salt;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 2 ** 32;
}

/** Writes the RGBA floats of the pixel (`x`, `y`) of a `width` px wide picture at `i`. */
type Drawn = (
  out: Float32Array,
  i: number,
  x: number,
  y: number,
  width: number,
) => void;

const gray = (out: Float32Array, i: number, value: number) => {
  out[i] = value;
  out[i + 1] = value;
  out[i + 2] = value;
  out[i + 3] = 1;
};
const flat =
  (value: number): Drawn =>
  (out, i) =>
    gray(out, i, value);
/** Two values, lit or not, each with 3 % of noise. */
const either = (lit: number, dark: number, x: number, y: number, on: boolean) =>
  (on ? lit : dark) * (1 + (noise(x, y, 5) - 0.5) * 0.06);

/** Soft color, patches 64 px a side and grain, as an ordinary photo has. */
const photo: Drawn = (out, i, x, y) => {
  const own = (((x >> 6) + (y >> 6)) % 5) * 0.05;
  const grain = own + (noise(x, y, 1) - 0.5) * 0.06;
  out[i] = 0.45 + 0.3 * Math.sin(x / 90) * Math.cos(y / 70) + grain;
  out[i + 1] = 0.4 + 0.3 * Math.sin(x / 130 + 1) * Math.cos(y / 50) + grain;
  out[i + 2] = 0.35 + 0.25 * Math.cos(x / 110 + y / 80) + grain;
  out[i + 3] = 1;
};
/** `photo` with its colors through `of`. */
const photoBy =
  (of: (value: number) => number): Drawn =>
  (out, i, x, y, width) => {
    photo(out, i, x, y, width);
    for (let c = i; c < i + 3; c++) out[c] = of(out[c]);
  };

/** 16-bit float's largest value: a sun in an HDR file. */
const SUN = 65504;

/** The pictures the filter is tried on, by name. */
export const RANK_PICTURES = {
  photo,
  // Far apart, close together.
  checks: (out, i, x, y) =>
    gray(out, i, either(0.9, 0.1, x, y, (((x >> 4) + (y >> 4)) & 1) === 1)),
  salt: (out, i, x, y) =>
    gray(out, i, either(0.95, 0.05, x, y, noise(x, y, 2) < 0.5)),
  // Past 0–1: below it, up to 2.5 times white, and up to 16 times.
  past: photoBy((v) => v * 3.5 - 1),
  bright: photoBy((v) => Math.min(16, 0.2 * 80 ** v)),
  // Clear and half clear, its colors kept.
  clear: (out, i, x, y, width) => {
    photo(out, i, x, y, width);
    out[i + 3] = Math.max(0, noise(x >> 3, y >> 3, 3) * 1.4 - 0.4);
  },
  // Bright places: one pixel, patches 40 px a side, a sky with its sun.
  one: (out, i, x, y, width) => {
    photo(out, i, x, y, width);
    if (x === width >> 1 && y === 20) gray(out, i, SUN);
  },
  tiles: (out, i, x, y) =>
    gray(
      out,
      i,
      either(
        60,
        0.1,
        x,
        y,
        ((Math.floor(x / 40) + Math.floor(y / 40)) & 1) === 1,
      ),
    ),
  sky: (out, i, x, y, width) => {
    // As wide a share of any picture as at 512 px.
    const k = width / 512;
    const away = Math.hypot(x - 350 * k, y - 150 * k) / k;
    const glow = 0.6 + 60 * Math.exp(-away / 40);
    gray(out, i, away < 12 ? SUN : either(glow, 0, x, y, true));
  },
  // Half a step up from an even one: the whole picture, and its left half.
  'flat 3/32': flat(3 / 32),
  'flat 7/32': flat(7 / 32),
  'flat -1/32': flat(-1 / 32),
  'half 3/32': (out, i, x, y, width) => {
    if (x * 2 < width) gray(out, i, 3 / 32);
    else photo(out, i, x, y, width);
  },
  // Past the farthest step there is, both ways.
  'flat million': flat(1e6),
  million: (out, i, x, y, width) => {
    const which = noise(Math.floor(x / 24), Math.floor(y / 24), 4) * 3;
    if (which < 1) gray(out, i, -1e6);
    else if (which < 2) gray(out, i, 1e6);
    else photo(out, i, x, y, width);
  },
} satisfies Record<string, Drawn>;

export type RankPicture = keyof typeof RANK_PICTURES;

/** `rows` rows of the picture from `top` on, as RGBA floats. */
export function rankRows(
  name: RankPicture,
  width: number,
  top: number,
  rows: number,
): Float32Array<ArrayBuffer> {
  const draw: Drawn = RANK_PICTURES[name];
  const out = new Float32Array(width * rows * 4);
  for (let y = 0, i = 0; y < rows; y++) {
    for (let x = 0; x < width; x++, i += 4) draw(out, i, x, top + y, width);
  }
  return out;
}

/** The step a value counts as: 4,080 to 1, in 32-bit floats, half a step to the even one. */
export function stepOf(value: number): number {
  const steps = Math.fround(Math.fround(value) * STEPS);
  const kept = Math.max(-2e9, Math.min(2e9, steps));
  const below = Math.floor(kept);
  const over = kept - below;
  if (over !== 0.5) return over < 0.5 ? below : below + 1;
  return below % 2 === 0 ? below : below + 1;
}

/**
 * Each pixel's step at place `target` of its window's put in order (the
 * square `radius` round it, edges held), of one channel's `steps`: counts
 * over the picture's own steps in order, a sum tree of them slid along
 * each row.
 */
export function rankedSteps(
  steps: Float64Array,
  width: number,
  height: number,
  radius: number,
  target: number,
): Float64Array {
  const own = Float64Array.from(new Set(steps)).sort();
  const places = new Map(Array.from(own, (step, i) => [step, i]));
  const placed = Int32Array.from(steps, (step) => places.get(step) ?? 0);
  let half = 1;
  while (half * 2 <= own.length) half *= 2;
  const out = new Float64Array(steps.length);
  for (let y = 0; y < height; y++) {
    const tree = new Int32Array(own.length + 1);
    const column = (at: number, by: 1 | -1) => {
      const x = Math.max(0, Math.min(width - 1, at));
      for (let dy = -radius; dy <= radius; dy++) {
        const row = Math.max(0, Math.min(height - 1, y + dy));
        for (
          let i = placed[row * width + x] + 1;
          i <= own.length;
          i += i & -i
        ) {
          tree[i] += by;
        }
      }
    };
    for (let x = -radius; x <= radius; x++) column(x, 1);
    for (let x = 0; x < width; x++) {
      if (x > 0) {
        column(x - 1 - radius, -1);
        column(x + radius, 1);
      }
      let at = 0;
      let below = 0;
      for (let leap = half; leap; leap >>= 1) {
        if (at + leap <= own.length && below + tree[at + leap] <= target) {
          at += leap;
          below += tree[at];
        }
      }
      out[y * width + x] = own[at];
    }
  }
  return out;
}

/**
 * Whether a float the filter gave is `step`, within what WGSL's division
 * may err (2.5 of its last place): the very step up to a million of them
 * (245 times white), past that as near as the float itself tells.
 */
export const isStep = (value: number, step: number) =>
  Math.abs(value * STEPS - Math.fround(step)) <=
  Math.max(0.01, Math.abs(step) * 4e-7);

/** What is filtered: a picture by name, its size, how far and which rank (the median unless given). */
export type RankCase = {
  picture: RankPicture;
  width: number;
  height: number;
  radius: number;
  rank?: number;
  /** The histograms, gone over otherwise than the engine does (`Sweep`), or the median by comparisons, whatever the radius. */
  by?: Partial<Sweep> | 'comparisons';
};

/** The place in a window's order `rankPicture` takes. */
const targetOf = (radius: number, rank: number) => {
  const all = (2 * radius + 1) ** 2;
  return Math.min(all - 1, Math.floor(rank * all));
};

/** `input` filtered as the case says; `told` hears the jobs of each go of the histograms. */
function ranked(
  device: GPUDevice,
  input: Picture,
  { radius, rank = 0.5, by }: RankCase,
  told?: (jobs: number) => void,
): Promise<Picture> | Picture {
  if (!by) return rankPicture(device, input, radius, rank);
  const r = Math.max(1, Math.round(radius));
  if (by === 'comparisons') {
    return runPixelPass(device, medianPass(r), input, {});
  }
  const sweep = { ...SWEEP, ...by };
  return histogramRank(device, input, r, targetOf(r, rank), sweep, told);
}

/**
 * The filter's result against the CPU's order of each window: how many
 * colors are another step, how many alphas are not the input's, the
 * result's floats hashed, for a build to be held to another on the same
 * machine, and the jobs of each go (told only where `by` is given).
 */
async function rankCheck(given: RankCase) {
  const { picture, width, height, radius, rank = 0.5 } = given;
  const goes: number[] = [];
  const device = await gpuDevice();
  const floats = rankRows(picture, width, 0, height);
  const input = pictureOfFloats(device, width, height, floats);
  const output = await ranked(device, input, given, (jobs) => goes.push(jobs));
  const made = await floatsOf(device, output);
  closePicture(device, output);
  closePicture(device, input);
  const r = Math.max(1, Math.round(radius));
  let apart = 0;
  let alpha = 0;
  for (let c = 0; c < 3; c++) {
    const steps = new Float64Array(width * height);
    for (let i = 0; i < steps.length; i++) steps[i] = stepOf(floats[i * 4 + c]);
    const want = rankedSteps(steps, width, height, r, targetOf(r, rank));
    for (let i = 0; i < want.length; i++) {
      if (!isStep(made[i * 4 + c], want[i])) apart++;
    }
  }
  for (let i = 3; i < made.length; i += 4) if (made[i] !== floats[i]) alpha++;
  const hash = bytesHash(new Uint8Array(made.buffer));
  return { apart, alpha, hash, goes };
}

/** Rows drawn and put on the GPU at once: 64 MB of a 6,000 px wide picture. */
const DRAWN_ROWS = 640;

/** The picture on the GPU, drawn a band at a time: 24 MP in one piece is 384 MB. */
function pictureNamed(
  device: GPUDevice,
  name: RankPicture,
  width: number,
  height: number,
): Picture {
  const out = newPicture(device, width, height);
  for (let top = 0; top < height; top += DRAWN_ROWS) {
    const rows = Math.min(DRAWN_ROWS, height - top);
    device.queue.writeTexture(
      { texture: out.texture, origin: [0, top] },
      rankRows(name, width, top, rows),
      { bytesPerRow: width * 16, rowsPerImage: rows },
      [width, rows],
    );
  }
  return out;
}

/**
 * How long the GPU goes on at a time while `run` runs: each submit's end
 * (`onSubmittedWorkDone`: a runner's GPU stamps no passes), the longest
 * time between two of them, and how many there were.
 */
async function longestSubmit(device: GPUDevice, run: () => Promise<unknown>) {
  const { queue } = device;
  const submit = queue.submit;
  const ends: Promise<number>[] = [];
  const began = performance.now();
  queue.submit = (buffers) => {
    submit.call(queue, buffers);
    ends.push(queue.onSubmittedWorkDone().then(() => performance.now()));
  };
  try {
    await run();
  } finally {
    queue.submit = submit;
  }
  let last = began;
  let longest = 0;
  for (const end of await Promise.all(ends)) {
    longest = Math.max(longest, end - last);
    last = Math.max(last, end);
  }
  return { submits: ends.length, longest: Math.round(longest * 10) / 10 };
}

/**
 * The filter timed on the GPU, its picture there already: `runs` after
 * `warmups` that aren't counted (none of them, in a browser just opened,
 * times the first with its shaders made), then its longest submit.
 */
async function rankTime({
  runs = 3,
  warmups = 1,
  submits = true,
  ...given
}: RankCase & { runs?: number; warmups?: number; submits?: boolean }) {
  const { picture, width, height } = given;
  const device = await gpuDevice();
  const input = pictureNamed(device, picture, width, height);
  const run = async () => {
    const out = await ranked(device, input, given);
    await device.queue.onSubmittedWorkDone();
    return out;
  };
  const after = (out: Picture) => closePicture(device, out);
  await device.queue.onSubmittedWorkDone();
  const timing = await timeRuns(run, { runs, warmups, after });
  const longest = submits
    ? await longestSubmit(device, async () => after(await run()))
    : null;
  closePicture(device, input);
  return { timing, ...longest };
}

/** The rank filter's hooks, by name, for `bench-gates.ts`. */
export const RANK_GATES = {
  'rank-check': rankCheck,
  'rank-time': rankTime,
};
