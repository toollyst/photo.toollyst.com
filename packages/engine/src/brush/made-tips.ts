import type { Tip } from '../core/brush/brush-tip';

/*
 * The tips of our own brushes, drawn by code: any thread makes one the
 * first time it is painted with, so a brush says only its name
 * ("made:leaf") and no picture of it goes with a photo. A stroke is the
 * same wherever it is drawn, so what a name draws never changes. Pure.
 */

/** Pixels each way of one. */
const SIDE = 256;
/** Squares each way what is on one is sorted into. */
const SQUARES = 24;

const clamp01 = (n: number) => (n < 0 ? 0 : n > 1 ? 1 : n);
const fade = (t: number) => t * t * (3 - 2 * t);
/** 0 up to `from`, 1 past `to`, smoothly between. */
const step = (from: number, to: number, value: number) =>
  fade(clamp01((value - from) / (to - from)));

/** A chance, 0–1, of two whole numbers. */
function chance(x: number, y: number, seed: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  n = Math.imul((n + Math.imul(seed, 1274126177)) ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

/** Smooth noise, 0–1, one bump a unit. */
function noise(x: number, y: number, seed: number): number {
  const [x0, y0] = [Math.floor(x), Math.floor(y)];
  const [tx, ty] = [fade(x - x0), fade(y - y0)];
  const a = chance(x0, y0, seed);
  const b = chance(x0 + 1, y0, seed);
  const c = chance(x0, y0 + 1, seed);
  const d = chance(x0 + 1, y0 + 1, seed);
  return a + (b - a) * tx + (c + (d - c) * tx - a - (b - a) * tx) * ty;
}

/** The same at finer and finer sizes, 0–1. */
function rough(x: number, y: number, seed: number, times = 4): number {
  let [sum, all] = [0, 0];
  for (let i = 0, by = 1, much = 1; i < times; i++, by *= 2, much /= 2) {
    sum += noise(x * by, y * by, seed + i) * much;
    all += much;
  }
  return sum / all;
}

/** Spots of any size: how near a place is to one, 0 far – 1 in it. */
function spots(
  count: number,
  seed: number,
  sizeOf: (chance: number, out: number) => number,
) {
  const all = Array.from({ length: count }, (_, i) => {
    const turn = chance(i, 1, seed) * Math.PI * 2;
    const out = Math.sqrt(chance(i, 2, seed)) * 0.96;
    return {
      x: Math.cos(turn) * out,
      y: Math.sin(turn) * out,
      r: sizeOf(chance(i, 3, seed), out),
    };
  });
  // Those near each square of the tip: few of them are looked at a place.
  const near = Array.from({ length: SQUARES * SQUARES }, (_, i) => {
    const wide = 2 / SQUARES;
    const [x, y] = [i % SQUARES, Math.floor(i / SQUARES)].map(
      (at) => (at + 0.5) * wide - 1,
    );
    return all.filter(
      (spot) => Math.hypot(x - spot.x, y - spot.y) < 1.15 * spot.r + wide,
    );
  });
  const square = (n: number) =>
    Math.min(SQUARES - 1, Math.floor(((n + 1) / 2) * SQUARES));
  return (x: number, y: number) => {
    let most = 0;
    for (const spot of near[square(y) * SQUARES + square(x)]) {
      const d = Math.hypot(x - spot.x, y - spot.y) / spot.r;
      if (d < 1.15) most = Math.max(most, 1 - step(0.8, 1.15, d));
    }
    return most;
  };
}

type Draw = (x: number, y: number) => number;

/** What each draws at a place of it, −1–1 each way from its middle: 0–1. */
const DRAWN = {
  /** The point of a pencil: grain, thicker in the middle. */
  graphite: () => (x, y) => {
    const d = Math.hypot(x, y);
    const grain = rough(x * 9 + 20, y * 9 + 20, 3);
    return step(0.36, 0.62, grain + 0.42 * (1 - d)) * (1 - step(0.72, 1, d));
  },
  /** The end of a stick of charcoal or chalk: broken at its edge. */
  chalk: () => (x, y) => {
    const d = Math.max(Math.abs(x) * 0.9, Math.abs(y));
    const edge = 0.78 + 0.2 * (rough(x * 4 + 9, y * 4 + 9, 11) - 0.5);
    const holes = step(0.3, 0.52, rough(x * 14 + 40, y * 14 + 40, 17));
    return (1 - step(edge - 0.08, edge + 0.06, d)) * (0.15 + 0.85 * holes);
  },
  /** Wax: a round end, its fine holes in rows. */
  wax: () => (x, y) => {
    const d = Math.hypot(x, y);
    const holes = step(0.28, 0.46, rough(x * 18 + 5, y * 11 + 5, 23, 3));
    return (1 - step(0.82, 0.97, d)) * holes;
  },
  /** Hairs of a flat brush side by side, as they stand on the paper. */
  bristles: () => (x, y) => {
    const hair = noise(y * 34 + 60, x * 1.2 + 4, 29);
    const long = 0.62 + 0.36 * noise(y * 15 + 8, 2, 31);
    const off = Math.abs(y) > 0.94 ? 0 : 1;
    return (
      off * step(0.34, 0.66, hair) * (1 - step(long - 0.12, long, Math.abs(x)))
    );
  },
  /** The same few and far between, dry. */
  dry: () => (x, y) => {
    const hair = noise(y * 46 + 60, x * 0.9 + 4, 37);
    const long = 0.5 + 0.45 * noise(y * 21 + 8, 2, 41);
    const off = Math.abs(y) > 0.95 ? 0 : 1;
    return (
      off * step(0.56, 0.78, hair) * (1 - step(long - 0.1, long, Math.abs(x)))
    );
  },
  /** A drop of water with paint in it: an uneven round, thick at its edge. */
  drop: () => (x, y) => {
    const turn = Math.atan2(y, x);
    const edge =
      0.8 +
      0.24 *
        (rough(Math.cos(turn) * 1.6 + 7, Math.sin(turn) * 1.6 + 7, 43) - 0.5);
    const d = Math.hypot(x, y) / edge;
    const inside = 0.62 + 0.2 * rough(x * 3 + 30, y * 3 + 30, 47);
    return (1 - step(0.93, 1.04, d)) * (inside + 0.3 * step(0.72, 0.96, d));
  },
  /** Fine drops of a spray, denser to the middle. */
  spray: () =>
    spots(520, 53, (n, out) => (0.008 + 0.02 * n * n) * (1.25 - 0.5 * out)),
  /** A few drops flung at once, large and small. */
  splatter: () =>
    spots(46, 59, (n, out) => (0.02 + 0.2 * n ** 4) * (1.2 - out * 0.7)),
  /** Many hard specks, as of dust or snow. */
  specks: () => spots(26, 61, (n) => 0.03 + 0.05 * n),
  /** A leaf with its stalk to the left, its veins left clear. */
  leaf: () => (x, y) => {
    const along = (x + 0.78) / 1.68;
    const stalk = x < -0.7 && Math.abs(y) < 0.025 && x > -0.97 ? 1 : 0;
    if (along <= 0 || along >= 1) return stalk;
    const wide = 0.62 * Math.sin(Math.PI * along ** 0.8) * (1 - 0.25 * along);
    const body = 1 - step(wide - 0.03, wide + 0.02, Math.abs(y));
    const middle = step(0.008, 0.028, Math.abs(y));
    const vein = Math.abs(((along * 7 - Math.abs(y) * 3.2 + 8) % 1) - 0.5);
    return Math.max(
      stalk,
      body * (0.35 + 0.65 * middle) * (0.62 + 0.38 * step(0.02, 0.1, vein)),
    );
  },
  /** Blades of grass from the foot up, bent by the wind. */
  grass: () => {
    const blades = Array.from({ length: 9 }, (_, i) => ({
      foot: -0.42 + 0.84 * chance(i, 1, 67),
      bend: (chance(i, 2, 67) - 0.42) * 0.95,
      high: 0.95 + 0.85 * chance(i, 3, 67),
      wide: 0.035 + 0.03 * chance(i, 4, 67),
    }));
    return (x, y) => {
      let most = 0;
      for (const { foot, bend, high, wide } of blades) {
        const up = (0.95 - y) / high;
        if (up < 0 || up > 1) continue;
        const middle = foot + bend * up * up;
        const half = wide * (1 - up) ** 0.7;
        most = Math.max(
          most,
          1 - step(half - 0.012, half + 0.008, Math.abs(x - middle)),
        );
      }
      return most;
    };
  },
  /** A puff of cloud: billows, soft to nothing. */
  cloud: () => (x, y) => {
    const d = Math.hypot(x, y * 1.15);
    const bumps = rough(x * 2.4 + 50, y * 2.4 + 50, 71, 5);
    return (
      step(0.16, 0.95, bumps * 1.15 + 0.35 - d * 0.95) * (1 - step(0.7, 1, d))
    );
  },
  /** A wisp of smoke, drawn out along its way. */
  smoke: () => (x, y) => {
    const d = Math.hypot(x, y);
    const bent = y + 0.22 * Math.sin(x * 3.1);
    const wisps = rough(x * 1.3 + 12, bent * 5 + 12, 73, 5);
    return (
      step(0.42, 0.86, wisps + 0.25 - d * 0.3) * (1 - step(0.45, 1, d)) * 0.9
    );
  },
  /** A star of light with four long rays. */
  star: () => (x, y) => {
    const ray = (a: number, b: number) =>
      (0.012 / (Math.abs(b) + 0.012)) * (1 - step(0.2, 1, Math.abs(a)));
    const d = Math.hypot(x, y);
    const turned =
      ray((x + y) * 0.9, (x - y) * 2) + ray((x - y) * 0.9, (x + y) * 2);
    const glow = 0.06 / (d * d * 12 + 0.06);
    return (
      clamp01(ray(x, y) + ray(y, x) + 0.4 * turned + glow) *
      (1 - step(0.85, 1, d))
    );
  },
} satisfies Record<string, () => Draw>;

export type MadeTip = keyof typeof DRAWN;

export const MADE_TIPS = Object.keys(DRAWN) as MadeTip[];

const NAMED = /^made:([a-z]+)$/;

/** The name of a tip made by code, as a brush says it; null for any other. */
export function madeTipName(text: string): MadeTip | null {
  const name = NAMED.exec(text)?.[1];
  return MADE_TIPS.find((each) => each === name) ?? null;
}

const made = new Map<MadeTip, Tip>();

/** A tip made by code; each pixel the mean of four places in it. */
export function madeTip(name: MadeTip): Tip {
  const known = made.get(name);
  if (known) return known;
  const draw: Draw = DRAWN[name]();
  const data = new Uint8Array(SIDE * SIDE);
  for (let y = 0; y < SIDE; y++) {
    for (let x = 0; x < SIDE; x++) {
      let sum = 0;
      for (const [dx, dy] of [
        [0.25, 0.25],
        [0.75, 0.25],
        [0.25, 0.75],
        [0.75, 0.75],
      ]) {
        sum += draw(((x + dx) / SIDE) * 2 - 1, ((y + dy) / SIDE) * 2 - 1);
      }
      data[y * SIDE + x] = Math.round(clamp01(sum / 4) * 255);
    }
  }
  const tip = { width: SIDE, height: SIDE, data };
  made.set(name, tip);
  return tip;
}
