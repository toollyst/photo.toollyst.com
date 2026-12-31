import { D50, labOfXyz, rgbOfLab, xyzOfLab } from '../core/color/color-space';
import {
  type ColorProfile,
  colorProfile,
  type ProfileSpec,
  pcsOfCoded,
} from './icc';

/*
 * A CMYK space made from how inks print, as Photoshop's Custom CMYK makes
 * one: the inks' colors on its paper (coated by default),
 * dot gain, how black replaces the gray in C, M and Y (GCR or UCR, and how
 * much), and the limits on black and on all ink together. Printing is a
 * Yule–Nielsen Neugebauer model; separating a color is solving that model
 * for the ink, then the black. Both are baked into an ICC profile's 16-bit
 * tables, so the space travels inside files like any other profile. Pure.
 */

export type BlackGeneration = 'none' | 'light' | 'medium' | 'heavy' | 'maximum';

/** What it is printed on: coated and uncoated sheets, and newsprint. */
export type PrintPaper = 'coated' | 'uncoated' | 'news';
export const PAPERS: readonly PrintPaper[] = ['coated', 'uncoated', 'news'];

export type CmykSetup = {
  /** The paper and ink colors, as CIELAB (D50) measured on the paper. */
  inks: PrintPaper;
  /** How much larger a 50% dot looks in print, in % (0–40): what a densitometer reads. */
  dotGain: number;
  /** GCR puts black in for the gray of any color; UCR only near neutrals. */
  separation: 'gcr' | 'ucr';
  blackGeneration: BlackGeneration;
  /** The most black ink, in % (0–100). */
  blackLimit: number;
  /** The most ink of all four together, in % (200–400). */
  totalLimit: number;
};

const SEPARATED = {
  separation: 'gcr',
  blackGeneration: 'medium',
  blackLimit: 100,
} as const;

/** How each paper is printed, as Photoshop's Custom CMYK sets it: its dots' gain and the ink it takes. */
export const PAPER_SETUPS: Record<PrintPaper, CmykSetup> = {
  coated: { inks: 'coated', dotGain: 17, ...SEPARATED, totalLimit: 300 },
  uncoated: { inks: 'uncoated', dotGain: 22, ...SEPARATED, totalLimit: 300 },
  news: { inks: 'news', dotGain: 26, ...SEPARATED, totalLimit: 240 },
};

export const CMYK_DEFAULT: CmykSetup = PAPER_SETUPS.coated;

/** Solid inks and their overprints on paper, CIELAB D50 (ISO 12647-2 and -3; what lies under black by the model). */
const INKS = {
  coated: {
    paper: [95, 0, -2],
    c: [55, -37, -50],
    m: [48, 74, -3],
    y: [89, -5, 93],
    my: [47, 68, 48],
    cy: [50, -65, 27],
    cm: [24, 22, -46],
    cmy: [23, 0, 0],
    k: [16, 0, 0],
  },
  uncoated: {
    paper: [95, 0, -2],
    c: [60, -26, -44],
    m: [56, 61, -1],
    y: [89, -4, 78],
    my: [54, 55, 27],
    cy: [54, -44, 14],
    cm: [38, 8, -31],
    cmy: [34, -1, -1],
    k: [31, 1, 1],
  },
  news: {
    paper: [85, 1, 5],
    c: [59, -24, -27],
    m: [56, 48, 1],
    y: [80, -1, 62],
    my: [54, 45, 26],
    cy: [55, -34, 17],
    cm: [42, 7, -23],
    cmy: [40, 0, 0],
    k: [37, 1, 4],
  },
} as const;

/** The Yule–Nielsen n: how much light spreads in the paper. */
const N = 1.6;
/** How a primary darkens under black: (primary / paper)^γ × black. */
const UNDER_BLACK = 0.3;

const clamp01 = (v: number) => (v <= 0 ? 0 : v >= 1 ? 1 : v);

type Model = {
  /** How much larger a 50 % dot looks, 0–1. */
  gain: number;
  paper: number[];
  /** Each of the 8 C/M/Y primaries' XYZ, and under solid black, as v^(1/n). */
  bare: number[][];
  under: number[][];
  /** The light solid black leaves, of the paper's. */
  solid: number;
};

function modelOf(setup: CmykSetup): Model {
  const inks = INKS[setup.inks];
  const xyz = (lab: readonly number[]) => xyzOfLab(lab[0], lab[1], lab[2]);
  const paper = xyz(inks.paper);
  const black = xyz(inks.k);
  // Order: none, c, m, y, cm, cy, my, cmy — by the bits c=1, m=2, y=4.
  const primaries = [
    inks.paper,
    inks.c,
    inks.m,
    inks.cm,
    inks.y,
    inks.cy,
    inks.my,
    inks.cmy,
  ].map(xyz);
  const root = (v: number[]) => v.map((c) => Math.max(0, c) ** (1 / N));
  return {
    gain: setup.dotGain / 100,
    paper,
    solid: black[1] / paper[1],
    bare: primaries.map(root),
    under: primaries.map((p) =>
      root(p.map((c, i) => black[i] * (c / paper[i]) ** UNDER_BLACK)),
    ),
  };
}

/**
 * How large a dot looks: `gain` more at 50 %, the most at about 40 %, as
 * ISO 12647-2's curves have it. It only ever rises, whatever the gain: a
 * curve that is flat before solid ink leaves the separation nowhere to go.
 */
const grown = (c: number, gain: number) => {
  const by = (2 * gain) / (0.5 - gain);
  return (c * (1 + by)) / (1 + by * c);
};

/**
 * The dot itself, of how large it looks: part of a gain is light caught in
 * the paper round it, which the model adds on its own.
 */
const covered = (looks: number, solid: number) =>
  (1 - (1 - looks * (1 - solid)) ** (1 / N)) / (1 - solid ** (1 / N));

/** The eight C, M and Y primaries with `black` (0–1) over them, as v^(1/n), one after another. */
function primariesUnder(model: Model, black: number): Float64Array {
  const k = covered(grown(clamp01(black), model.gain), model.solid);
  const out = new Float64Array(24);
  for (let p = 0; p < 8; p++)
    for (let i = 0; i < 3; i++)
      out[p * 3 + i] = (1 - k) * model.bare[p][i] + k * model.under[p][i];
  return out;
}

const mixed = new Float64Array(3);

/** CIELAB's own curve, of a part of the white's light. */
const part = (t: number) =>
  t > 216 / 24389 ? Math.cbrt(t) : ((24389 / 27) * t + 16) / 116;

/** The PCS Lab of C, M and Y (0–1) over a black's primaries, paper-relative as ICC profiles say it, into `out`. */
function printedLab(
  model: Model,
  primaries: Float64Array,
  cmy: ArrayLike<number>,
  out: number[],
) {
  const c = covered(grown(clamp01(cmy[0]), model.gain), model.solid);
  const m = covered(grown(clamp01(cmy[1]), model.gain), model.solid);
  const y = covered(grown(clamp01(cmy[2]), model.gain), model.solid);
  mixed[0] = mixed[1] = mixed[2] = 0;
  for (let p = 0; p < 8; p++) {
    const w = (p & 1 ? c : 1 - c) * (p & 2 ? m : 1 - m) * (p & 4 ? y : 1 - y);
    if (!w) continue;
    for (let i = 0; i < 3; i++) mixed[i] += w * primaries[p * 3 + i];
  }
  // The paper is the white.
  const fx = part(mixed[0] ** N / model.paper[0]);
  const fy = part(mixed[1] ** N / model.paper[1]);
  const fz = part(mixed[2] ** N / model.paper[2]);
  out[0] = 116 * fy - 16;
  out[1] = 500 * (fx - fy);
  out[2] = 200 * (fy - fz);
}

/** The Lab an ink mix prints as, paper-relative. */
export function cmykToLab(setup: CmykSetup, cmyk: ArrayLike<number>) {
  const model = modelFor(setup);
  const out = [0, 0, 0];
  printedLab(model, primariesUnder(model, cmyk[3]), cmyk, out);
  return out;
}

const models = new Map<string, Model>();
const modelFor = (setup: CmykSetup) => {
  const key = JSON.stringify(setup);
  let model = models.get(key);
  if (!model) {
    model = modelOf(setup);
    models.set(key, model);
  }
  return model;
};

const START = {
  none: 1,
  light: 0.4,
  medium: 0.2,
  heavy: 0.1,
  maximum: 0,
} as const;
const STRENGTH = {
  none: 0,
  light: 0.6,
  medium: 0.85,
  heavy: 1,
  maximum: 1,
} as const;

/** How much black replaces a gray component `g` (0–1). */
function blackFor(setup: CmykSetup, g: number, chroma: number): number {
  const start = START[setup.blackGeneration];
  if (g <= start || setup.blackGeneration === 'none') return 0;
  let k =
    setup.blackGeneration === 'maximum'
      ? g
      : STRENGTH[setup.blackGeneration] * ((g - start) / (1 - start)) ** 1.4;
  // UCR leaves color alone: black only where it is nearly gray.
  if (setup.separation === 'ucr') k *= clamp01(1 - chroma / 25);
  return Math.min(k, setup.blackLimit / 100);
}

const error = (a: number[], b: number[]) =>
  (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;

const STEPS = 40;

/**
 * C, M and Y for a Lab target with black fixed: damped Gauss–Newton on the
 * model, kept inside 0–1, so a color out of gamut ends at the nearest edge.
 */
function solveCmy(
  model: Model,
  target: number[],
  k: number,
  start: number[],
): number[] {
  const primaries = primariesUnder(model, k);
  const labAt = (v: number[]) => {
    const out = [0, 0, 0];
    printedLab(model, primaries, v, out);
    return out;
  };
  let x = start.slice(0, 3);
  let lab = labAt(x);
  let e = error(lab, target);
  let damping = 1e-3;
  for (let step = 0; step < STEPS && e > 1e-4; step++) {
    const before = e;
    const h = 1e-4;
    const columns = [0, 1, 2].map((j) => {
      const moved = x.slice();
      moved[j] = x[j] + h > 1 ? x[j] - h : x[j] + h;
      const d = moved[j] - x[j];
      return labAt(moved).map((v, i) => (v - lab[i]) / d);
    });
    // J^T J + λ diag, J^T r.
    const JtJ = [0, 1, 2].map((a) =>
      [0, 1, 2].map((b) =>
        columns[a].reduce((s, _, i) => s + columns[a][i] * columns[b][i], 0),
      ),
    );
    const r = target.map((t, i) => t - lab[i]);
    const Jtr = [0, 1, 2].map((a) =>
      columns[a].reduce((s, v, i) => s + v * r[i], 0),
    );
    // An ink at its edge that wants past it is left there, and the others
    // go on along the edge.
    for (let a = 0; a < 3; a++) {
      if (Jtr[a] < 0 ? x[a] > 0 : x[a] < 1) continue;
      Jtr[a] = 0;
      for (let b = 0; b < 3; b++) JtJ[a][b] = JtJ[b][a] = a === b ? 1 : 0;
    }
    let moved = false;
    for (let tries = 0; tries < 6 && !moved; tries++) {
      const A = JtJ.map((row, a) =>
        row.map((v, b) => (a === b ? v * (1 + damping) + 1e-9 : v)),
      );
      const delta = solve3(A, Jtr);
      const next = x.map((v, i) => clamp01(v + delta[i]));
      const nextLab = labAt(next);
      const nextE = error(nextLab, target);
      if (nextE < e) {
        x = next;
        lab = nextLab;
        e = nextE;
        damping = Math.max(1e-6, damping / 4);
        moved = true;
      } else damping *= 8;
    }
    if (!moved || before - e < 1e-6 * before) break;
  }
  return x;
}

function solve3(A: number[][], b: number[]): number[] {
  const [[a, b1, c], [d, e, f], [g, h, i]] = A;
  const det = a * (e * i - f * h) - b1 * (d * i - f * g) + c * (d * h - e * g);
  if (Math.abs(det) < 1e-12) return [0, 0, 0];
  const inv = [
    [e * i - f * h, c * h - b1 * i, b1 * f - c * e],
    [f * g - d * i, a * i - c * g, c * d - a * f],
    [d * h - e * g, b1 * g - a * h, a * e - b1 * d],
  ];
  return inv.map((row) => row.reduce((s, v, k) => s + (v * b[k]) / det, 0));
}

/** The ink for a Lab color (paper-relative), separated as the setup says. */
export function separate(setup: CmykSetup, lab: number[]): number[] {
  const model = modelFor(setup);
  // From what a screen's color would take of the inks: near enough that a
  // color ends at the same ink whatever was worked out before it.
  const start = rgbOfLab(lab[0], lab[1], lab[2]).map((v) =>
    Math.min(0.95, Math.max(0.05, 1 - v / 255)),
  );
  const plain = solveCmy(model, lab, 0, start);
  const chroma = Math.hypot(lab[1], lab[2]);
  const k = blackFor(setup, Math.min(...plain), chroma);
  let cmy = k
    ? solveCmy(
        model,
        lab,
        k,
        plain.map((v) => clamp01(v - k)),
      )
    : plain;
  const limit = setup.totalLimit / 100 - k;
  const sum = cmy[0] + cmy[1] + cmy[2];
  if (sum > limit) cmy = cmy.map((v) => (v * Math.max(0, limit)) / sum);
  return [...cmy, k];
}

/** Points along each axis of the profile's tables. */
const TO_PCS_GRID = 11;
const FROM_PCS_GRID = 17;

const identity = (n: number) =>
  Array.from({ length: n }, () => ({ kind: 'gamma' as const, gamma: 1 }));

const NAMES: Record<BlackGeneration, string> = {
  none: 'no black',
  light: 'light',
  medium: 'medium',
  heavy: 'heavy',
  maximum: 'maximum',
};

/** A CMYK setup as an ICC profile (16-bit tables, Lab PCS). */
export function cmykSpec(setup: CmykSetup): ProfileSpec {
  const model = modelFor(setup);
  const n4 = TO_PCS_GRID;
  const toPcs = new Float32Array(n4 ** 4 * 3);
  let at = 0;
  const TOP = 65535 / 65280;
  const lab = [0, 0, 0];
  const blacks = Array.from({ length: n4 }, (_, k) =>
    primariesUnder(model, k / (n4 - 1)),
  );
  for (let c = 0; c < n4; c++)
    for (let m = 0; m < n4; m++)
      for (let y = 0; y < n4; y++)
        for (let k = 0; k < n4; k++) {
          printedLab(
            model,
            blacks[k],
            [c, m, y].map((v) => v / (n4 - 1)),
            lab,
          );
          toPcs[at++] = clamp01(lab[0] / 100 / TOP);
          toPcs[at++] = clamp01((lab[1] + 128) / 255 / TOP);
          toPcs[at++] = clamp01((lab[2] + 128) / 255 / TOP);
        }
  const n3 = FROM_PCS_GRID;
  const fromPcs = new Float32Array(n3 ** 3 * 4);
  // Solving for the ink is what takes time, and a photo's colors are a part
  // of all there are: each point as it is first read.
  const solved = new Uint8Array(n3 ** 3);
  const work = (index: number) => {
    const point = index / 4;
    if (solved[point]) return;
    solved[point] = 1;
    const place = [n3 * n3, n3, 1].map(
      (stride) => (Math.floor(point / stride) % n3) / (n3 - 1),
    );
    const lab = labOfXyz(pcsOfCoded('Lab', 'legacy', place));
    fromPcs.set(separate(setup, lab), index);
  };
  const paper = model.paper;
  return {
    name: `Custom CMYK (${setup.inks}, ${setup.separation.toUpperCase()} ${NAMES[setup.blackGeneration]}, ${setup.dotGain}% dot gain, ${setup.totalLimit}% ink)`,
    copyright: 'No copyright, use freely',
    deviceClass: 'prtr',
    model: 'cmyk',
    pcs: 'Lab',
    white: paper.map((v) => v),
    tables: {
      A2B0: {
        direction: 'AToB',
        a: identity(4),
        clut: { grid: [n4, n4, n4, n4], outputs: 3, data: toPcs },
        b: identity(3),
        pcsCoding: 'legacy',
      },
      B2A0: {
        direction: 'BToA',
        m: identity(3),
        clut: { grid: [n3, n3, n3], outputs: 4, data: fromPcs, work },
        a: identity(4),
        pcsCoding: 'legacy',
      },
    },
    intent: 'perceptual',
  };
}

const profiles = new Map<string, ColorProfile>();

/** The profile of a CMYK setup, made once. */
export function cmykProfile(setup: CmykSetup = CMYK_DEFAULT): ColorProfile {
  const key = JSON.stringify(setup);
  let profile = profiles.get(key);
  if (!profile) {
    profile = colorProfile(cmykSpec(setup));
    profiles.set(key, profile);
  }
  return profile;
}
