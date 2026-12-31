import { D50, labOfXyz, xyzOfLab } from '../core/color/color-space';
import {
  type ColorProfile,
  codedOfPcs,
  colorProfile,
  type ProfileSpec,
  pcsOfCoded,
} from './icc';

/*
 * A CMYK space made from how inks print, as Photoshop's Custom CMYK makes
 * one: the inks' colors on paper (ISO 12647-2's coated paper by default),
 * dot gain, how black replaces the gray in C, M and Y (GCR or UCR, and how
 * much), and the limits on black and on all ink together. Printing is a
 * Yule–Nielsen Neugebauer model; separating a color is solving that model
 * for the ink, then the black. Both are baked into an ICC profile's 16-bit
 * tables, so the space travels inside files like any other profile. Pure.
 */

export type BlackGeneration = 'none' | 'light' | 'medium' | 'heavy' | 'maximum';

export type CmykSetup = {
  /** The paper and ink colors, as CIELAB (D50) measured on the paper. */
  inks: 'coated';
  /** How much a 50% dot grows on press, in % (0–40). */
  dotGain: number;
  /** GCR puts black in for the gray of any color; UCR only near neutrals. */
  separation: 'gcr' | 'ucr';
  blackGeneration: BlackGeneration;
  /** The most black ink, in % (0–100). */
  blackLimit: number;
  /** The most ink of all four together, in % (200–400). */
  totalLimit: number;
};

/** Photoshop's Custom CMYK, but on ISO coated paper. */
export const CMYK_DEFAULT: CmykSetup = {
  inks: 'coated',
  dotGain: 20,
  separation: 'gcr',
  blackGeneration: 'medium',
  blackLimit: 100,
  totalLimit: 300,
};

/** Solid inks and their overprints on paper, CIELAB D50 (ISO 12647-2 PC1; CMY and K overprints by the model). */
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
} as const;

/** The Yule–Nielsen n: how much light spreads in the paper. */
const N = 2;
/** How a primary darkens under black: (primary / paper)^γ × black. */
const UNDER_BLACK = 0.3;

const clamp01 = (v: number) => (v <= 0 ? 0 : v >= 1 ? 1 : v);

type Model = {
  setup: CmykSetup;
  paper: number[];
  /** Each of the 8 C/M/Y primaries' XYZ, and under solid black, as v^(1/n). */
  bare: number[][];
  under: number[][];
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
    setup,
    paper,
    bare: primaries.map(root),
    under: primaries.map((p) =>
      root(p.map((c, i) => black[i] * (c / paper[i]) ** UNDER_BLACK)),
    ),
  };
}

/** A dot's printed coverage: `c` plus the gain, the most at 50%. */
const grown = (c: number, gain: number) => clamp01(c + gain * 4 * c * (1 - c));

/** Absolute XYZ of an ink mix (0–1 each). */
function printed(model: Model, cmyk: ArrayLike<number>): number[] {
  const g = model.setup.dotGain / 100;
  const [c, m, y, k] = [0, 1, 2, 3].map((i) => grown(clamp01(cmyk[i]), g));
  const out = [0, 0, 0];
  for (let p = 0; p < 8; p++) {
    const w = (p & 1 ? c : 1 - c) * (p & 2 ? m : 1 - m) * (p & 4 ? y : 1 - y);
    if (!w) continue;
    const bare = model.bare[p];
    const under = model.under[p];
    for (let i = 0; i < 3; i++)
      out[i] += w * ((1 - k) * bare[i] + k * under[i]);
  }
  return out.map((v) => v ** N);
}

/** Media-relative PCS XYZ: the paper is the white, as ICC profiles say it. */
const relative = (model: Model, xyz: number[]) =>
  xyz.map((v, i) => (v * D50[i]) / model.paper[i]);

/** The Lab an ink mix prints as, paper-relative. */
export function cmykToLab(setup: CmykSetup, cmyk: ArrayLike<number>) {
  const model = modelFor(setup);
  return labOfXyz(relative(model, printed(model, cmyk)));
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
  const labAt = (v: number[]) =>
    labOfXyz(relative(model, printed(model, [v[0], v[1], v[2], k])));
  let x = start.slice(0, 3);
  let lab = labAt(x);
  let e = error(lab, target);
  let damping = 1e-3;
  for (let step = 0; step < 20 && e > 1e-4; step++) {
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
    // Out of gamut it only creeps along the edge: stop there.
    if (!moved || before - e < 1e-3 * before) break;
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
export function separate(
  setup: CmykSetup,
  lab: number[],
  start = [0.5, 0.5, 0.5],
): number[] {
  const model = modelFor(setup);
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
  for (let c = 0; c < n4; c++)
    for (let m = 0; m < n4; m++)
      for (let y = 0; y < n4; y++)
        for (let k = 0; k < n4; k++) {
          const xyz = relative(
            model,
            printed(
              model,
              [c, m, y, k].map((v) => v / (n4 - 1)),
            ),
          );
          for (const v of codedOfPcs('Lab', 'legacy', xyz)) toPcs[at++] = v;
        }
  const n3 = FROM_PCS_GRID;
  const fromPcs = new Float32Array(n3 ** 3 * 4);
  at = 0;
  let warm = [0.5, 0.5, 0.5];
  for (let L = 0; L < n3; L++)
    for (let a = 0; a < n3; a++)
      for (let b = 0; b < n3; b++) {
        const xyz = pcsOfCoded('Lab', 'legacy', [
          L / (n3 - 1),
          a / (n3 - 1),
          b / (n3 - 1),
        ]);
        const ink = separate(setup, labOfXyz(xyz), warm);
        warm = ink.slice(0, 3).map((v) => clamp01(v + ink[3]));
        for (const v of ink) fromPcs[at++] = v;
      }
  const paper = model.paper;
  return {
    name: `Custom CMYK (${setup.separation.toUpperCase()} ${NAMES[setup.blackGeneration]}, ${setup.dotGain}% dot gain, ${setup.totalLimit}% ink)`,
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
        clut: { grid: [n3, n3, n3], outputs: 4, data: fromPcs },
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
