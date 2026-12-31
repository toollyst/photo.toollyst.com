import {
  type FillCut,
  filledInPieces,
  filledParallel,
  inpaint,
  inpaintParallel,
} from '@photo/engine/testing';
import { describe, expect, test } from 'vitest';

import { qualityOf } from '../src/check/quality';

/*
 * Content-aware fill's quality, the GPU engine's parallel fill (its
 * reference, `inpaintParallel`) against the 8-bit engine's sequential one
 * (`inpaint`), on the same pictures, holes and seeds: the pictures of the
 * engine's specs and the bench (made in code as they make them) and a few
 * of every kind (smooth, periodic, noisy, an edge across the hole, a hole
 * at the border). Three numbers each, all lower is better:
 *
 * - energy: for every 7 × 7 patch touching the hole, its distance to the
 *   nearest patch wholly outside it (searched exhaustively), mean of the
 *   squared differences a pixel, levels²: how well the fill is made of the
 *   picture's own texture.
 * - error: mean |difference| from the picture as it was under the hole,
 *   levels (each hole is punched in a picture whose content there is
 *   known; the spot is painted over a known picture).
 * - findings: `qualityOf`'s halos, seams and flattened areas of the filled
 *   picture against the one before.
 *
 * Each over five seeds. The parallel fill must not be worse: per picture
 * its energy at most the sequential one's, over all pictures less, and no
 * more findings. Measured (2026-10-27, with the large and sparse holes):
 * energy 53.62 against 57.74 over all (−7%), the closest pictures the
 * smooth gradient (24.52 against 24.69), the stroke across bricks (21.38
 * against 21.73) and the bricks at the left edge (11.59 against 12.03);
 * error 7.50 against 7.91; findings the same (one halo in three of five
 * noise fills at the top edge and in each large noise fill, both ways).
 * The table prints with the test. A panorama's edges (E-17) are among the
 * holes, and filled again in two pieces, as a panorama past 48 MP is.
 */

type Bytes = { width: number; height: number; data: Uint8ClampedArray };
type Case = {
  name: string;
  /** The picture to fill (`truth` with something painted on, or the same). */
  picture: Bytes;
  /** What is under the hole. */
  truth: Bytes;
  hole: Uint8Array;
};

/** A seeded stream of 0–1 numbers (an LCG, as the bench's grain). */
function stream(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1103515245 + 12345) & 0x7fffffff;
    return state / 0x7fffffff;
  };
}

function painted(
  width: number,
  height: number,
  color: (x: number, y: number) => number[],
): Bytes {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [r, g, b] = color(x, y);
      data.set([r, g, b, 255], (y * width + x) * 4);
    }
  }
  return { width, height, data };
}

const hex = (h: string) =>
  [1, 3, 5].map((i) => Number.parseInt(h.slice(i, i + 2), 16));
const mix = (a: number[], b: number[], t: number) =>
  a.map((v, i) => v + (b[i] - v) * t);

/** The bench's photo (`render/bench/bench-pictures.ts`): a sky, a sun, bars and grain. */
function benchPhoto(width: number, height: number): Bytes {
  const stops: [number, number[]][] = [
    [0, hex('#1d3b6e')],
    [0.55, hex('#f3c27a')],
    [1, hex('#2b2118')],
  ];
  const bars = Array.from({ length: 24 }, (_, i) => ((i * 0.618) % 1) * width);
  const out = painted(width, height, (x, y) => {
    const t = (y + 0.5) / height;
    const k = t < 0.55 ? 0 : 1;
    let color = mix(
      stops[k][1],
      stops[k + 1][1],
      (t - stops[k][0]) / (stops[k + 1][0] - stops[k][0]),
    );
    const r =
      Math.hypot(x + 0.5 - width * 0.7, y + 0.5 - height * 0.45) /
      (height * 0.4);
    if (r < 1) color = mix(color, [255, 244, 214], 0.9 * (1 - r));
    if (y >= height * 0.6 && bars.some((b) => x >= b && x < b + width / 40)) {
      color = hex('#3a5a40');
    }
    return color;
  });
  let seed = 1;
  for (let i = 0; i < out.data.length; i += 4) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    const n = (seed % 9) - 4;
    for (let c = 0; c < 3; c++) out.data[i + c] += n;
  }
  return out;
}

function ellipseHole(
  width: number,
  height: number,
  area: number[],
): Uint8Array {
  const [x, y, w, h] = area;
  const hole = new Uint8Array(width * height);
  const cx = (x + w / 2) * width;
  const cy = (y + h / 2) * height;
  const rx = (w / 2) * width;
  const ry = (h / 2) * height;
  for (let py = 0; py < height; py++) {
    for (let px = 0; px < width; px++) {
      if (((px + 0.5 - cx) / rx) ** 2 + ((py + 0.5 - cy) / ry) ** 2 <= 1) {
        hole[py * width + px] = 1;
      }
    }
  }
  return hole;
}

function boxHole(width: number, height: number, area: number[]): Uint8Array {
  const [x, y, w, h] = area;
  const hole = new Uint8Array(width * height);
  for (
    let py = Math.round(y * height);
    py < Math.round((y + h) * height);
    py++
  ) {
    for (
      let px = Math.round(x * width);
      px < Math.round((x + w) * width);
      px++
    ) {
      hole[py * width + px] = 1;
    }
  }
  return hole;
}

/** Two discs that overlap: a hole that is not convex. */
function blobHole(width: number, height: number, area: number[]): Uint8Array {
  const [x, y, w, h] = area;
  const a = ellipseHole(width, height, [x, y, w * 0.65, h * 0.65]);
  const b = ellipseHole(width, height, [
    x + w * 0.35,
    y + h * 0.35,
    w * 0.65,
    h * 0.65,
  ]);
  return a.map((v, i) => v | b[i]);
}

function cases(): Case[] {
  const out: Case[] = [];
  const punched = (name: string, truth: Bytes, hole: Uint8Array) =>
    out.push({ name, picture: truth, truth, hole });

  // The bench's photo and its holes (`render/bench/bench-models.ts`'s HOLE and
  // its third case), and a larger one.
  const photo = benchPhoto(160, 120);
  punched(
    'bench photo, bench ellipse',
    photo,
    ellipseHole(160, 120, [0.42, 0.3, 0.1, 0.14]),
  );
  punched(
    'bench photo, on the bars',
    photo,
    ellipseHole(160, 120, [0.2, 0.55, 0.12, 0.1]),
  );
  punched(
    'bench photo, large blob',
    photo,
    blobHole(160, 120, [0.3, 0.25, 0.22, 0.28]),
  );

  // The retouch spec's: a green spot in red beside blue, filled in a box.
  const spotTruth = painted(128, 96, (x) =>
    x < 64 ? [255, 0, 0] : [0, 0, 255],
  );
  const spotHole = ellipseHole(128, 96, [0.2, 0.4, 0.1, 0.2]);
  out.push({
    name: 'spot in red beside blue',
    picture: painted(128, 96, (x, y) =>
      spotHole[y * 128 + x] ? [0, 255, 0] : x < 64 ? [255, 0, 0] : [0, 0, 255],
    ),
    truth: spotTruth,
    hole: boxHole(128, 96, [0.15, 0.33, 0.2, 0.34]),
  });

  const random = stream(11);
  const gradient = painted(128, 96, (x, y) => [
    40 + (x / 128) * 180,
    30 + (y / 96) * 200,
    128 + 60 * Math.sin((x + y) / 40),
  ]);
  punched(
    'smooth gradient, disc',
    gradient,
    ellipseHole(128, 96, [0.38, 0.33, 0.2, 0.27]),
  );
  const stripes = painted(128, 96, (x) =>
    x % 8 < 4 ? [230, 230, 230] : [30, 60, 90],
  );
  punched('stripes, box', stripes, boxHole(128, 96, [0.4, 0.35, 0.16, 0.25]));
  const diagonal = painted(128, 96, (x, y) =>
    mix(
      [200, 120, 40],
      [40, 80, 160],
      0.5 + 0.5 * Math.sin(((x + y) * 2 * Math.PI) / 11),
    ),
  );
  punched(
    'diagonal waves, blob',
    diagonal,
    blobHole(128, 96, [0.35, 0.3, 0.25, 0.32]),
  );
  const noise = painted(128, 96, () => {
    const v = 90 + random() * 80;
    return [v, v * 0.9 + random() * 20, v * 0.7 + random() * 30];
  });
  punched('noise, disc', noise, ellipseHole(128, 96, [0.4, 0.35, 0.18, 0.24]));
  const edge = painted(128, 96, (x, y) => {
    const n = (random() - 0.5) * 24;
    return y > 40 + 0.35 * (x - 64)
      ? [60 + n, 70 + n, 50 + n]
      : [190 + n, 200 + n, 215 + n];
  });
  punched(
    'edge across, ellipse',
    edge,
    ellipseHole(128, 96, [0.4, 0.3, 0.2, 0.3]),
  );
  const bricks = painted(128, 96, (x, y) => {
    const row = Math.floor(y / 8);
    const mortar = y % 8 === 0 || (x + (row % 2) * 8) % 16 === 0;
    const n = (random() - 0.5) * 20;
    return mortar
      ? [200 + n, 195 + n, 185 + n]
      : [150 + n, 60 + n / 2, 45 + n / 2];
  });
  punched('bricks, box', bricks, boxHole(128, 96, [0.42, 0.4, 0.17, 0.22]));
  punched(
    'bricks at the left edge',
    bricks,
    boxHole(128, 96, [0, 0.3, 0.12, 0.3]),
  );
  punched(
    'noise at the top edge',
    noise,
    ellipseHole(128, 96, [0.5, -0.1, 0.2, 0.3]),
  );

  // Large holes (their box past 64 px, where a fill's jumps reach farther
  // than in the pictures above): thin lines and a horizon across, bricks,
  // noise.
  const lines = painted(160, 120, (_, y) => {
    const n = (random() - 0.5) * 10;
    if (y % 10 === 0) return [40 + n, 40 + n, 50 + n];
    return y < 64 ? [150 + n, 185 + n, 225 + n] : [95 + n, 120 + n, 70 + n];
  });
  punched(
    'large: thin lines, horizon',
    lines,
    boxHole(160, 120, [0.25, 0.2, 0.5, 0.6]),
  );
  const largeBricks = painted(160, 120, (x, y) => {
    const row = Math.floor(y / 8);
    const mortar = y % 8 === 0 || (x + (row % 2) * 8) % 16 === 0;
    const n = (random() - 0.5) * 20;
    return mortar
      ? [200 + n, 195 + n, 185 + n]
      : [150 + n, 60 + n / 2, 45 + n / 2];
  });
  punched(
    'large: bricks, ellipse',
    largeBricks,
    ellipseHole(160, 120, [0.25, 0.2, 0.5, 0.6]),
  );
  const largeNoise = painted(160, 120, () => {
    const v = 90 + random() * 80;
    return [v, v * 0.9 + random() * 20, v * 0.7 + random() * 30];
  });
  punched(
    'large: noise, blob',
    largeNoise,
    blobHole(160, 120, [0.2, 0.15, 0.6, 0.7]),
  );

  // Sparse holes whose box is the whole picture: a stroke across it, and
  // the four corners Straighten with Fill leaves.
  const stroke = new Uint8Array(160 * 120);
  for (let y = 0; y < 120; y++) {
    for (let x = 0; x < 160; x++) {
      // Within 1.5 px of the line from (4, 8) to (156, 112).
      const d = Math.abs(104 * (x - 4) - 152 * (y - 8)) / Math.hypot(104, 152);
      if (d <= 1.5) stroke[y * 160 + x] = 1;
    }
  }
  punched('sparse: a stroke across bricks', largeBricks, stroke);
  const corners = new Uint8Array(160 * 120);
  for (let y = 0; y < 120; y++) {
    for (let x = 0; x < 160; x++) {
      if (Math.min(x, 159 - x) + Math.min(y, 119 - y) < 18) {
        corners[y * 160 + x] = 1;
      }
    }
  }
  punched('sparse: four corners of the photo', benchPhoto(160, 120), corners);
  out.push(...edgeCases());
  return out;
}

/** What a panorama's cases are named by. */
const PANORAMA = 'panorama: ';

/**
 * What stitching leaves clear (E-17): the bowed band two shots wrapped
 * round a cylinder leave along the top and bottom, the step where the
 * second was held lower, and the wedge perspective opens at an end; of the
 * bench's photo and of bricks.
 */
function edgeCases(): Case[] {
  const [width, height] = [160, 120];
  const holeWhere = (clear: (x: number, y: number) => boolean) => {
    const hole = new Uint8Array(width * height);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (clear(x, y)) hole[y * width + x] = 1;
      }
    }
    return hole;
  };
  // Two shots 100 px wide, 60 apart, the lens 0.8 of a width.
  const half = Math.atan(1 / 1.6);
  const band = (x: number) =>
    Math.min(
      ...[0, 60].map((left) => {
        const u = (x - left - 50) / 50;
        return Math.abs(u) > 1
          ? Number.POSITIVE_INFINITY
          : ((1 - Math.cos(u * half)) / (1 - Math.cos(half))) * 14;
      }),
    );
  const wedge = (x: number) => (x < 70 ? ((70 - x) / 70) * 24 : 0);
  const random = stream(23);
  const bricks = painted(width, height, (x, y) => {
    const n = (random() - 0.5) * 20;
    const row = Math.floor(y / 8);
    return y % 8 === 0 || (x + (row % 2) * 8) % 16 === 0
      ? [200 + n, 195 + n, 185 + n]
      : [150 + n, 60 + n / 2, 45 + n / 2];
  });
  const holes = {
    'bowed band': holeWhere((x, y) => y < band(x) || y >= height - band(x)),
    steps: holeWhere((x, y) => (x >= 88 ? y < 10 : y >= height - 10)),
    wedge: holeWhere((x, y) => y < wedge(x) || y >= height - wedge(x)),
  };
  return Object.entries({
    photo: benchPhoto(width, height),
    bricks,
  }).flatMap(([name, picture]) =>
    Object.entries(holes).map(([shape, hole]) => ({
      name: `${PANORAMA}${name}, ${shape}`,
      picture,
      truth: picture,
      hole,
    })),
  );
}

const R = 3;

/** Whether the patch round (x, y) touches the hole, and whether it is wholly outside it. */
function nearHole(hole: Uint8Array, width: number, height: number) {
  const near = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!hole[y * width + x]) continue;
      for (let dy = -R; dy <= R; dy++) {
        for (let dx = -R; dx <= R; dx++) {
          const sx = x + dx;
          const sy = y + dy;
          if (sx >= 0 && sy >= 0 && sx < width && sy < height)
            near[sy * width + sx] = 1;
        }
      }
    }
  }
  return near;
}

/**
 * Mean over the patches touching the hole (wholly inside the picture) of
 * the squared difference a pixel (RGB, levels²) to the nearest patch
 * wholly outside it. Every such patch is tried, all those as far from their
 * own as each other at once: a patch's difference is a sum over a square,
 * which the next one along shares but for a column and a row.
 */
function energyOf({ width, height, data }: Bytes, hole: Uint8Array): number {
  const near = nearHole(hole, width, height);
  const targets: number[] = [];
  let [x0, y0, x1, y1] = [width, height, 0, 0];
  for (let y = R; y < height - R; y++) {
    for (let x = R; x < width - R; x++) {
      if (!near[y * width + x]) continue;
      targets.push(y * width + x);
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
    }
  }
  const nearest = new Int32Array(width * height).fill(0x7fffffff);
  const rgb = Int32Array.from(data);
  const side = 2 * R + 1;
  const wide = x1 - x0 + side;
  // The squared differences of the rows a patch is high, and of each column of them.
  const rows = Array.from({ length: side }, () => new Int32Array(wide));
  const columns = new Int32Array(wide);
  for (let dy = R - y1; dy <= height - R - 1 - y0; dy++) {
    for (let dx = R - x1; dx <= width - R - 1 - x0; dx++) {
      // Only where both patches are in the picture is there anything to say.
      const left = Math.max(0, R - x0 - dx);
      const right = Math.min(x1 - x0, width - R - 1 - x0 - dx);
      const top = Math.max(y0, R - dy);
      const bottom = Math.min(y1, height - R - 1 - dy);
      if (left > right || top > bottom) continue;
      const to = (dy * width + dx) * 4;
      const end = right + side;
      columns.fill(0);
      for (const row of rows) row.fill(0);
      for (let y = top - R; y <= bottom + R; y++) {
        const row = rows[(y + side) % side];
        let a = (y * width + x0 - R + left) * 4;
        for (let i = left; i < end; i++, a += 4) {
          const d0 = rgb[a] - rgb[a + to];
          const d1 = rgb[a + 1] - rgb[a + to + 1];
          const d2 = rgb[a + 2] - rgb[a + to + 2];
          const d = d0 * d0 + d1 * d1 + d2 * d2;
          columns[i] += d - row[i];
          row[i] = d;
        }
        if (y < top + R) continue;
        let sum = 0;
        for (let i = left; i < left + side - 1; i++) sum += columns[i];
        let p = (y - R) * width + x0 + left;
        for (let i = left; i <= right; i++, p++) {
          sum += columns[i + side - 1];
          if (sum < nearest[p] && !near[p + dy * width + dx]) nearest[p] = sum;
          sum -= columns[i];
        }
      }
    }
  }
  return (
    targets.reduce((sum, t) => sum + nearest[t], 0) /
    (side * side * 3) /
    targets.length
  );
}

function errorOf(filled: Bytes, truth: Bytes, hole: Uint8Array): number {
  let sum = 0;
  let count = 0;
  for (let p = 0; p < hole.length; p++) {
    if (!hole[p]) continue;
    for (let c = 0; c < 3; c++)
      sum += Math.abs(filled.data[p * 4 + c] - truth.data[p * 4 + c]);
    count += 3;
  }
  return sum / count;
}

function findingsOf(filled: Bytes, before: Bytes): number {
  const { halo, seam, flattened, more } = qualityOf(filled, before);
  return (
    halo.length +
    seam.length +
    flattened.length +
    more.halo +
    more.seam +
    more.flattened
  );
}

function sequential({ picture, hole }: Case, seed: number): Bytes {
  return inpaint(picture, hole, { seed });
}

function parallel({ picture, hole }: Case, seed: number): Bytes {
  const { width, height, data } = picture;
  const floats = Float32Array.from(data, (v) => v / 255);
  const filled = inpaintParallel(floats, width, height, hole, { seed });
  return {
    width,
    height,
    data: Uint8ClampedArray.from(filled, (v) => Math.round(v * 255)),
  };
}

/** The two pieces of a small picture (160 × 120): each three quarters of it, as 48 MP are of two 45 MP shots' 64 (`FILL_CUT`). */
const PIECES: FillCut = { whole: 14400, round: 15 };

/** `picture` as floats, clear where the hole is, as a stitched panorama is. */
const clearIn = ({ picture: { width, height, data }, hole }: Case) => ({
  width,
  height,
  data: Float32Array.from(data, (v, i) =>
    i % 4 === 3 && hole[i >> 2] ? 0 : v / 255,
  ),
});

/** `fill` in the pieces and order a large panorama is filled in. */
const inPieces =
  (fill: (each: Case, seed: number) => Bytes) =>
  (each: Case, seed: number): Bytes => {
    const { width, height } = each.picture;
    const filled = filledInPieces(
      clearIn(each),
      (area, clear) => {
        const bytes = {
          ...area,
          data: Uint8ClampedArray.from(area.data, (v) => Math.round(v * 255)),
        };
        const part = { name: '', picture: bytes, truth: bytes, hole: clear };
        return Float32Array.from(fill(part, seed).data, (v) => v / 255);
      },
      PIECES,
    );
    return {
      width,
      height,
      data: Uint8ClampedArray.from(filled, (v) => Math.round(v * 255)),
    };
  };

/** The parallel fill in them, all of it brought to what is round it once they are in, as the GPU's Fill Edges does. */
function parallelInPieces(each: Case, seed: number): Bytes {
  const { width, height } = each.picture;
  const filled = filledParallel(clearIn(each), PIECES, seed);
  return {
    width,
    height,
    data: Uint8ClampedArray.from(filled, (v) => Math.round(v * 255)),
  };
}

const SEEDS = [1, 2, 3, 4, 5];

/**
 * The seeds a panorama's edges are filled with in pieces. On bricks the
 * two fills lie 0.2–2 % apart, less than five seeds' mean wanders (±1.2 %,
 * one seed's 0.5 deciding it), so theirs is the mean of twenty; a photo's
 * lie 20 % and more apart.
 */
const seedsInPieces = (name: string) =>
  name.includes('bricks') ? Array.from({ length: 20 }, (_, i) => i + 1) : SEEDS;

type Score = { energy: number; error: number; findings: number };

function scored(
  each: Case,
  fill: (c: Case, seed: number) => Bytes,
  seeds = SEEDS,
): Score {
  const total = { energy: 0, error: 0, findings: 0 };
  for (const seed of seeds) {
    const filled = fill(each, seed);
    total.energy += energyOf(filled, each.hole);
    total.error += errorOf(filled, each.truth, each.hole);
    total.findings += findingsOf(filled, each.picture);
  }
  return {
    energy: total.energy / seeds.length,
    error: total.error / seeds.length,
    findings: total.findings / seeds.length,
  };
}

const results = cases().map((each) => ({
  each,
  name: each.name,
  old: scored(each, sequential),
  now: scored(each, parallel),
}));

describe('content-aware fill: parallel against sequential', () => {
  test('prints the table', () => {
    const f = (n: number) => n.toFixed(2).padStart(8);
    const lines = [
      `${'picture'.padEnd(30)}  energy old    new   error old    new   findings old  new`,
      ...results.map(
        ({ name, old, now }) =>
          `${name.padEnd(30)} ${f(old.energy)} ${f(now.energy)} ${f(old.error)} ${f(now.error)} ${f(old.findings)} ${f(now.findings)}`,
      ),
    ];
    const sum = (key: keyof Score, side: 'old' | 'now') =>
      results.reduce((s, r) => s + r[side][key], 0) / results.length;
    lines.push(
      `${'mean'.padEnd(30)} ${f(sum('energy', 'old'))} ${f(sum('energy', 'now'))} ${f(sum('error', 'old'))} ${f(sum('error', 'now'))} ${f(sum('findings', 'old'))} ${f(sum('findings', 'now'))}`,
    );
    console.log(lines.join('\n'));
  });

  test('is made of the picture’s texture at least as well, over all pictures', () => {
    const old = results.reduce((s, r) => s + r.old.energy, 0);
    const now = results.reduce((s, r) => s + r.now.energy, 0);
    expect(now).toBeLessThanOrEqual(old);
  });

  test.each(results.map((r) => [r.name, r] as const))(
    '%s: not worse',
    (_, { old, now }) => {
      expect(now.energy).toBeLessThanOrEqual(old.energy);
    },
  );

  test('finds no more halos, seams or flattened areas', () => {
    const old = results.reduce((s, r) => s + r.old.findings, 0);
    const now = results.reduce((s, r) => s + r.now.findings, 0);
    expect(now).toBeLessThanOrEqual(old);
  });
});

describe('a panorama’s edges filled in pieces', () => {
  const edges = results
    .filter(({ name }) => name.startsWith(PANORAMA))
    .map(({ each, name, old }) => ({
      name,
      whole: old,
      old: scored(each, inPieces(sequential), seedsInPieces(name)),
      now: scored(each, parallelInPieces, seedsInPieces(name)),
    }));

  test('prints the table', () => {
    const f = (n: number) => n.toFixed(2).padStart(8);
    const row = (key: keyof Score, { whole, old, now }: (typeof edges)[0]) =>
      `${f(whole[key])}${f(old[key])}${f(now[key])}`;
    console.log(
      [
        `${'sequential whole, in two pieces; parallel in two'.padEnd(48)}energy / error / findings`,
        ...edges.map(
          (each) =>
            `${each.name.padEnd(30)}${row('energy', each)}  ${row('error', each)}  ${row('findings', each)}`,
        ),
      ].join('\n'),
    );
  });

  test.each(edges.map((r) => [r.name, r] as const))(
    '%s: not worse than the sequential fill in the same pieces',
    (_, { old, now }) => {
      expect(now.energy).toBeLessThanOrEqual(old.energy);
    },
  );

  test('is better, over all pictures, than the sequential fill of the whole', () => {
    const sum = (side: 'whole' | 'old' | 'now', key: keyof Score) =>
      edges.reduce((s, r) => s + r[side][key], 0);
    expect(sum('now', 'energy')).toBeLessThanOrEqual(sum('whole', 'energy'));
    expect(sum('now', 'findings')).toBeLessThanOrEqual(sum('old', 'findings'));
  });
});

describe('content-aware fill: one fill whatever the seed', () => {
  // A hole along two edges of the picture (Straighten with Fill's corners)
  // can come out as two regions each copied from its own place, bars
  // sheared where they meet, on some seeds and not others (RT-192: three
  // of 24 seeds with six rounds between).
  test('the four corners fill alike on every seed', () => {
    const each = cases().find((c) => c.name.includes('four corners'));
    if (!each) throw new Error('No corners case.');
    const energies = Array.from({ length: 12 }, (_, i) =>
      energyOf(parallel(each, i + 1), each.hole),
    );
    expect(Math.max(...energies)).toBeLessThan(Math.min(...energies) * 1.15);
  });
});
