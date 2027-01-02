import { boxMean } from '../core/pixels/box-blur';
import type { Pixels } from './pixels';

/*
 * Dust on the sensor: a speck lies a little over it, so each photo has the
 * same round, soft shadow, which takes an equal share of every color. It
 * shows where the photo is even (a sky, a wall) and is what is looked for
 * there: a bird is darker and hard, a nail is hard, a leaf is colored, a
 * cloud isn't round. When in doubt it is left: one missed is one more
 * press, a star healed is a photo changed. Pure.
 */

/** A speck: its middle (0–1 of the picture), its width (of the shorter side), the share of light it takes, and how sure it is that it is one (1 and up). */
export type DustSpeck = {
  x: number;
  y: number;
  size: number;
  takes: number;
  sure: number;
};

/** The specks looked for, from the smallest: how far their blur reaches, of the shorter side. */
const SCALES = [0.0009, 0.0014, 0.0022, 0.0034, 0.0053, 0.0082, 0.0125];
/** A speck is this many cells of its grid in reach: coarser says no less of it. */
const CELLS = 1.4;
/** What is round a speck is read so many times as far. */
const ROUND = 2.6;
/**
 * No speck is narrower than this, of the shorter side: it lies a millimeter
 * or more over the sensor, and the light comes through a hole no smaller
 * than f/22. What is, is a fault of the picture's making.
 */
const NARROWEST = 0.0022;
/** What is left about one (natural logs of light) is no more than this: in clouds and leaves a dark place is theirs. */
const EVEN = 0.02;
/** The least light a speck takes to be told (natural logs), at the highest sensitivity and the lowest. */
const FAINT = 0.0105;
const CLEAR = 0.09;
/** The most: darker than this is a thing. */
const DARK = 0.75;
/** How much more than the grain one stands out. */
const GRAIN = 3.6;
/** How much deeper it is than what is left about it once a leaning ground and a round shadow are taken off. */
const CLEAN = 5.5;
/** How much of those two is enough to be looked at, and to be healed at the highest sensitivity and at the lowest. */
const MAYBE = 0.8;
const UNSURE = 0.67;
const SURE = 2;
/** Others like it this near (of the shorter side), at least half as deep, say that it is a pattern: how much surer it has to be for each, and for how many. */
const NEAR = 0.073;
const OTHERS = 0.2;
const MOST_OTHERS = 20;
/** How far apart the colors it takes are, of what it takes. */
const COLORED = 0.3;
/**
 * How much of its reach its edge takes: less is a thing in focus (told where
 * there are pixels enough), more is no shadow with an edge at all.
 */
const SOFT = 0.5;
const SOFTEST = 1.15;
const TOLD = 3.5;
/** One too small to tell so takes this much at most: a small shadow is a faint one. */
const SMALL = 0.28;
/** Too dark to say, and too bright: nothing is taken of what was past white. */
const BLACK = 0.012;
const WHITE = 0.985;

const LINEAR = Float32Array.from({ length: 256 }, (_, i) => {
  const v = i / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
});

const LOGS = LINEAR.map((v) => Math.log(Math.max(1e-4, v)));

const DIRECTIONS = Array.from({ length: 8 }, (_, i) => {
  const turn = (i * Math.PI) / 4;
  return [Math.cos(turn), Math.sin(turn)] as const;
});

const bounded = (sensitivity: number) =>
  Math.min(100, Math.max(0, sensitivity)) / 100;

/** Those that stand out enough at a sensitivity 0–100. */
export const dustAt = <D extends DustSpeck>(
  specks: readonly D[],
  sensitivity: number,
): D[] => {
  const k = bounded(sensitivity);
  const least = CLEAR * (FAINT / CLEAR) ** k;
  const sureness = SURE + (UNSURE - SURE) * k;
  return specks.filter(
    ({ takes, sure }) => -Math.log(1 - takes) >= least && sure >= sureness,
  );
};

/** The picture as logs of light: all of it, and what its red has over its blue. */
type Plane = {
  width: number;
  height: number;
  light: Float32Array;
  color: Float32Array;
};

function planeOf({ width, height, data }: Pixels): Plane {
  const count = width * height;
  const light = new Float32Array(count);
  const color = new Float32Array(count);
  for (let p = 0; p < count; p++) {
    const r = LINEAR[data[p * 4]];
    const g = LINEAR[data[p * 4 + 1]];
    const b = LINEAR[data[p * 4 + 2]];
    light[p] = Math.log(Math.max(1e-4, 0.25 * r + 0.5 * g + 0.25 * b));
    color[p] = LOGS[data[p * 4]] - LOGS[data[p * 4 + 2]];
  }
  return { width, height, light, color };
}

/** Values on a grid `by` times as coarse, each the mean of its cells. */
function coarse(
  values: Float32Array,
  width: number,
  height: number,
  by: number,
) {
  const across = Math.ceil(width / by);
  const down = Math.ceil(height / by);
  if (by === 1) return { values, width, height };
  const sum = new Float32Array(across * down);
  const of = new Uint16Array(across * down);
  for (let y = 0; y < height; y++) {
    const row = Math.floor(y / by) * across;
    for (let x = 0; x < width; x++) {
      const to = row + Math.floor(x / by);
      sum[to] += values[y * width + x];
      of[to]++;
    }
  }
  for (let i = 0; i < sum.length; i++) sum[i] /= of[i];
  return { values: sum, width: across, height: down };
}

/** How far the two boxes reach that stand for a Gaussian of `sigma`. */
const reachOf = (sigma: number) =>
  Math.max(1, Math.round((Math.sqrt(6 * sigma * sigma + 1) - 1) / 2));

function smooth(
  values: Float32Array,
  width: number,
  height: number,
  sigma: number,
) {
  const out = values.slice();
  const reach = reachOf(sigma);
  for (let pass = 0; pass < 2; pass++) boxMean(out, width, height, reach);
  return out;
}

/** How far these usually are from 0 in a part of the grid, in Gaussian terms, by tiles: the grain of a sky isn't that of the trees under it. */
function grainOf(values: Float32Array, width: number, height: number) {
  const TILE = 64;
  const across = Math.max(1, Math.round(width / TILE));
  const down = Math.max(1, Math.round(height / TILE));
  const tiles = new Float32Array(across * down);
  for (let row = 0; row < down; row++) {
    for (let col = 0; col < across; col++) {
      const some: number[] = [];
      const every = Math.max(1, Math.floor((TILE * TILE) / 160));
      const [x0, x1] = [col, col + 1].map((c) =>
        Math.round((c * width) / across),
      );
      const [y0, y1] = [row, row + 1].map((r) =>
        Math.round((r * height) / down),
      );
      const cells = (x1 - x0) * (y1 - y0);
      for (let i = 0; i < cells; i += every) {
        const y = y0 + Math.floor(i / (x1 - x0));
        some.push(Math.abs(values[y * width + x0 + (i % (x1 - x0))]));
      }
      some.sort((a, b) => a - b);
      tiles[row * across + col] = 1.4826 * (some[some.length >> 1] ?? 0);
    }
  }
  return (x: number, y: number) =>
    tiles[
      Math.min(down - 1, Math.floor((y * down) / height)) * across +
        Math.min(across - 1, Math.floor((x * across) / width))
    ];
}

type Found = DustSpeck & { px: number; py: number; reach: number };

/** How wide a shadow is tried, in its blur's reach, and how far round it is looked. */
const WIDTHS = [1.25, 1.8, 2.5];
const SEEN = 5;

/** The cells about a place, and what a round shadow of each width takes of them. */
type Shadows = {
  reach: number;
  cells: readonly (readonly [number, number])[];
  takes: readonly Float64Array[];
};

function shadowsOf(s: number): Shadows {
  const reach = Math.ceil(s * SEEN);
  const cells: [number, number][] = [];
  for (let y = -reach; y <= reach; y++) {
    for (let x = -reach; x <= reach; x++) {
      if (Math.hypot(x, y) <= s * SEEN) cells.push([x, y]);
    }
  }
  return {
    reach,
    cells,
    takes: WIDTHS.map((width) =>
      Float64Array.from(
        cells,
        ([x, y]) =>
          1 / (1 + Math.exp((Math.hypot(x, y) / (width * s) - 1) * 4)),
      ),
    ),
  };
}

/**
 * The round shadow that fits best on a ground that leans: how deep it is,
 * and how far what is left is from it, as a mean (as if it were a speck of
 * its own). The cells lie alike every way, so the lean is found apart.
 */
function fitted(
  values: Float32Array,
  width: number,
  at: number,
  { cells, takes }: Shadows,
): { depth: number; left: number } {
  const n = cells.length;
  let sum = 0;
  let sx = 0;
  let sy = 0;
  let xx = 0;
  for (let i = 0; i < n; i++) {
    const [x, y] = cells[i];
    const v = values[at + y * width + x];
    sum += v;
    sx += v * x;
    sy += v * y;
    xx += x * x;
  }
  const [mean, ax, ay] = [sum / n, sx / xx, sy / xx];
  let best = { depth: 0, left: Number.POSITIVE_INFINITY };
  for (const of of takes) {
    let t = 0;
    let tt = 0;
    let tv = 0;
    let vv = 0;
    for (let i = 0; i < n; i++) {
      const [x, y] = cells[i];
      const v = values[at + y * width + x] - mean - ax * x - ay * y;
      t += of[i];
      tt += of[i] * of[i];
      tv += of[i] * v;
      vv += v * v;
    }
    const along = tt - (t * t) / n;
    const depth = -tv / along;
    const left = Math.sqrt(Math.max(0, vv - (tv * tv) / along) / n);
    if (left < best.left) best = { depth, left };
  }
  return best;
}

/** The specks of one size. */
function specksOf(plane: Plane, sigma: number): Found[] {
  const by = Math.max(1, Math.floor(sigma / CELLS));
  const grid = coarse(plane.light, plane.width, plane.height, by);
  const { width, height, values } = grid;
  const s = sigma / by;
  const shadows = shadowsOf(s);
  const room = Math.max(shadows.reach, Math.ceil(s * 2.4) + 1) + 1;
  if (width < room * 2 + 3 || height < room * 2 + 3) return [];
  const near = smooth(values, width, height, s * 0.8);
  const stands = smooth(values, width, height, s * ROUND);
  for (let i = 0; i < stands.length; i++) stands[i] -= near[i];
  const grainAt = grainOf(stands, width, height);
  const r = Math.max(1, Math.round(s));
  const far = s * 2.4;
  const found: Found[] = [];
  const [black, white] = [Math.log(BLACK), Math.log(WHITE)];
  for (let y = room; y < height - room; y++) {
    for (let x = room; x < width - room; x++) {
      const at = y * width + x;
      const here = stands[at];
      if (here < FAINT * 0.6) continue;
      const light = near[at] + here;
      if (light < black || light > white) continue;
      // Most are seen not to be the top of anything by the cells beside them.
      if (
        stands[at - 1] > here ||
        stands[at + 1] > here ||
        stands[at - width] > here ||
        stands[at + width] > here
      ) {
        continue;
      }
      let top = true;
      for (let dy = -r; dy <= r && top; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (stands[at + dy * width + dx] > here) {
            top = false;
            break;
          }
        }
      }
      if (!top) continue;
      const grain = here / (grainAt(x, y) * GRAIN + 1e-6);
      if (grain < MAYBE) continue;
      // Whichever way, it is over a little farther on.
      if (
        DIRECTIONS.some(
          ([dx, dy]) =>
            stands[
              Math.round(y + dy * far) * width + Math.round(x + dx * far)
            ] >
            0.5 * here,
        )
      ) {
        continue;
      }
      const { depth, left } = fitted(near, width, at, shadows);
      const clean = depth / (left * CLEAN + 1e-6);
      if (depth < FAINT || clean < MAYBE || left > EVEN) continue;
      const speck = closer(plane, {
        x: (x + 0.5) * by - 0.5,
        y: (y + 0.5) * by - 0.5,
        sigma,
      });
      if (speck) {
        found.push({
          ...speck,
          sure: Math.min(grain, clean),
          reach: sigma * 1.5,
        });
      }
    }
  }
  return found;
}

/** A place read ring by ring of the picture's own pixels: how deep its shadow is, and how far out so much of it is left. */
function ringsAt(plane: Plane, x: number, y: number, reach: number) {
  const far = Math.min(reach, x, y, plane.width - 1 - x, plane.height - 1 - y);
  const rings = Math.max(6, Math.min(40, Math.ceil(far)));
  const light = new Float64Array(rings);
  const tone = new Float64Array(rings);
  const of = new Float64Array(rings);
  for (let py = Math.ceil(y - far); py <= y + far; py++) {
    for (let px = Math.ceil(x - far); px <= x + far; px++) {
      const d = Math.hypot(px - x, py - y);
      if (d >= far) continue;
      const ring = Math.floor((d / far) * rings);
      light[ring] += plane.light[py * plane.width + px];
      tone[ring] += plane.color[py * plane.width + px];
      of[ring]++;
    }
  }
  const outside = Math.floor(rings * 0.7);
  /** The mean over rings from one to another. */
  const over = (sum: Float64Array, from: number, to: number) => {
    let all = 0;
    let count = 0;
    for (let i = from; i < to; i++) {
      all += sum[i];
      count += of[i];
    }
    return count ? all / count : Number.NaN;
  };
  const mean = Array.from(light, (_, i) => over(light, i, i + 1));
  for (let i = 1; i < rings; i++) {
    if (Number.isNaN(mean[i])) mean[i] = mean[i - 1];
  }
  if (Number.isNaN(mean[0])) mean[0] = mean[1];
  const base = over(light, outside, rings);
  const inner = Math.max(1, Math.round(rings * 0.08));
  // A ring darker than the middle: the deepest counts.
  const depth =
    base -
    Math.min(
      mean.slice(0, inner).reduce((a, b) => a + b, 0) / inner,
      ...mean.slice(0, Math.ceil(rings / 2)),
    );
  return {
    base,
    depth,
    whereAt(share: number) {
      for (let i = rings - 1; i > 0; i--) {
        const [a, b] = [base - mean[i], base - mean[i - 1]];
        if (b >= share * depth && a < share * depth) {
          return ((i + 0.5 - (share * depth - a) / (b - a || 1)) / rings) * far;
        }
      }
      return 0;
    },
    /** How far its color is from that outside, within so far of its middle. */
    tint(within: number) {
      const core = Math.max(1, Math.round((within / far) * rings));
      const apart = over(tone, 0, core) - over(tone, outside, rings);
      return Number.isNaN(apart) ? 0 : Math.abs(apart);
    },
  };
}

/** Where the middle of a shadow is, by how dark each pixel about it is. */
function middleOf(
  plane: Plane,
  { x, y }: { x: number; y: number },
  { base, depth }: { base: number; depth: number },
  reach: number,
) {
  let [sum, sx, sy] = [0, 0, 0];
  for (let py = Math.ceil(y - reach); py <= y + reach; py++) {
    if (py < 0 || py >= plane.height) continue;
    for (let px = Math.ceil(x - reach); px <= x + reach; px++) {
      if (px < 0 || px >= plane.width) continue;
      if (Math.hypot(px - x, py - y) > reach) continue;
      const dark = base - plane.light[py * plane.width + px] - depth / 4;
      if (dark <= 0) continue;
      sum += dark;
      sx += dark * px;
      sy += dark * py;
    }
  }
  return sum ? { x: sx / sum, y: sy / sum } : { x, y };
}

/** A speck looked at closer: where its middle is, how much it takes, how wide it is; null when it isn't dust. */
function closer(
  plane: Plane,
  { x, y, sigma }: { x: number; y: number; sigma: number },
) {
  const first = ringsAt(plane, x, y, sigma * 5);
  if (first.depth < FAINT || first.depth > DARK) return null;
  const at = middleOf(plane, { x, y }, first, first.whereAt(0.5) * 1.5);
  const { depth, whereAt, tint } = ringsAt(plane, at.x, at.y, sigma * 5);
  const half = whereAt(0.5);
  if (!half || depth < FAINT || depth > DARK) return null;
  const edge = whereAt(0.15) - whereAt(0.8);
  if (edge > SOFTEST * half) return null;
  if (half > TOLD ? edge < SOFT * half : depth > SMALL) return null;
  // Every color alike: what is between us and the sky has one of its own.
  if (tint(half * 0.7) > COLORED * depth + 0.01) return null;
  const short = Math.min(plane.width, plane.height);
  const size = (2 * whereAt(0.25)) / short;
  if (size < NARROWEST) return null;
  return {
    px: at.x,
    py: at.y,
    x: Math.round(((at.x + 0.5) / plane.width) * 1e5) / 1e5,
    y: Math.round(((at.y + 0.5) / plane.height) * 1e5) / 1e5,
    size: Math.round(size * 1e5) / 1e5,
    takes: Math.round((1 - Math.exp(-depth)) * 1e4) / 1e4,
  };
}

/** All specks of a picture, however faint (`dustAt`), the surest first. */
export function findDust(pixels: Pixels): DustSpeck[] {
  const plane = planeOf(pixels);
  const short = Math.min(plane.width, plane.height);
  const found = SCALES.flatMap((scale) => {
    const sigma = scale * short;
    return sigma < 0.8 ? [] : specksOf(plane, sigma);
  });
  found.sort((a, b) => b.sure - a.sure);
  const kept: Found[] = [];
  for (const each of found) {
    const taken = kept.some(
      (other) =>
        Math.hypot(other.px - each.px, other.py - each.py) <
        Math.max(other.reach, each.reach, (each.size * short) / 2) * 1.4,
    );
    if (!taken) kept.push(each);
  }
  return kept
    .map(({ px, py, reach: _, ...speck }) => {
      let others = 0;
      for (const each of kept) {
        const d = Math.hypot(each.px - px, each.py - py);
        if (d && d < NEAR * short && each.takes >= speck.takes / 2) others++;
      }
      const sure = speck.sure - OTHERS * Math.min(MOST_OTHERS, others);
      return { ...speck, sure: Math.round(sure * 100) / 100 };
    })
    .filter(({ sure }) => sure >= UNSURE)
    .sort((a, b) => b.sure - a.sure);
}
