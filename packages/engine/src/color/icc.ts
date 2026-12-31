import {
  D50,
  inverse,
  labOfXyz,
  type Mat3,
  transform,
  xyzOfLab,
} from '../core/color/color-space';

/*
 * Color profiles as ICC describes them, in the form the reader, the writer
 * and the transforms share (`ProfileSpec`): a matrix and curves for RGB and
 * gray screens, tables (AToB / BToA pipelines) for printers and anything
 * else. Values between steps are 0–1, as ICC's own processing model is; the
 * profile connection space (PCS) is D50 XYZ with white Y 1, media-relative.
 * Pure: numbers only.
 */

export type ColorModel = 'rgb' | 'cmyk' | 'gray' | 'lab';

/** How a color leaves one gamut for another (ICC's rendering intents). */
export type Intent = 'perceptual' | 'relative' | 'saturation' | 'absolute';

export const INTENTS: readonly Intent[] = [
  'perceptual',
  'relative',
  'saturation',
  'absolute',
];

export const CHANNELS: Record<ColorModel, number> = {
  rgb: 3,
  cmyk: 4,
  gray: 1,
  lab: 3,
};

/** A tone curve: a power, ICC's parametric curves, or a table of 0–1 values. */
export type Curve =
  | { kind: 'gamma'; gamma: number }
  | { kind: 'para'; type: 0 | 1 | 2 | 3 | 4; params: number[] }
  | { kind: 'table'; values: Float32Array };

/** A color lookup table: `grid` points along each input, `outputs` values at each, first input slowest. */
export type Clut = {
  grid: number[];
  outputs: number;
  data: Float32Array;
  /** Works out the point at an index of `data`, where it isn't yet: a table made as it is read. Read whole, it is `wholeClut`. */
  work?: (index: number) => void;
};

/** All of a table's points, those not read yet too. */
export function wholeClut({ data, outputs, work }: Clut): Float32Array {
  if (work) for (let i = 0; i < data.length; i += outputs) work(i);
  return data;
}

/**
 * One table of a profile, as ICC's lutAtoB / lutBtoA run it: AToB is
 * A curves → CLUT → M curves → matrix → B curves; BToA the other way round.
 * The 8- and 16-bit tables of older profiles are the same pipes.
 */
export type Pipe = {
  direction: 'AToB' | 'BToA';
  a?: Curve[];
  clut?: Clut;
  m?: Curve[];
  /** 3 × 3 then an offset of 3, row by row. */
  matrix?: number[];
  b?: Curve[];
  /** How the PCS side is coded: `legacy` is the 16-bit tables' Lab (L 100 at 0xFF00). */
  pcsCoding: 'legacy' | 'v4';
};

export type TableTag = 'A2B0' | 'A2B1' | 'A2B2' | 'B2A0' | 'B2A1' | 'B2A2';

export type ProfileSpec = {
  name: string;
  copyright?: string;
  /** ICC's version when it is 4: its perceptual tables are made for one black of their own. */
  version?: 4;
  deviceClass: 'mntr' | 'prtr' | 'scnr' | 'spac' | 'abst';
  model: ColorModel;
  pcs: 'XYZ' | 'Lab';
  /** The media white (D50, white Y 1): D50 itself for a screen. */
  white: number[];
  black?: number[];
  /** Matrix and curves: RGB primaries' XYZ (D50) and a curve per channel; gray has one curve. */
  shaper?: { primaries?: number[][]; curves: Curve[] };
  tables: Partial<Record<TableTag, Pipe>>;
  /** The intent the profile says its creator meant. */
  intent?: Intent;
};

/** A profile ready to convert: device values (0–1) to and from PCS XYZ, D50, media-relative. */
export type ColorProfile = {
  spec: ProfileSpec;
  channels: number;
  toPcs(intent: Intent): (device: ArrayLike<number>) => number[];
  fromPcs(intent: Intent): (xyz: ArrayLike<number>) => number[];
};

const clamp01 = (v: number) => (v <= 0 ? 0 : v >= 1 ? 1 : v);

/** A curve's value at `x` (0–1). */
export function curveAt(curve: Curve, x: number): number {
  switch (curve.kind) {
    case 'gamma':
      return x <= 0 ? 0 : x ** curve.gamma;
    case 'table': {
      const { values } = curve;
      if (values.length === 0) return x;
      if (values.length === 1) return values[0];
      const at = clamp01(x) * (values.length - 1);
      const i = Math.min(values.length - 2, Math.floor(at));
      return values[i] + (values[i + 1] - values[i]) * (at - i);
    }
    case 'para': {
      const [g, a = 1, b = 0, c = 0, d = 0, e = 0, f = 0] = curve.params;
      const power = (v: number) => (v > 0 ? v ** g : 0);
      switch (curve.type) {
        case 0:
          return power(x);
        case 1:
          return x >= -b / a ? power(a * x + b) : 0;
        case 2:
          return x >= -b / a ? power(a * x + b) + c : c;
        case 3:
          return x >= d ? power(a * x + b) : c * x;
        default:
          return x >= d ? power(a * x + b) + e : c * x + f;
      }
    }
  }
}

const INVERSE_SIZE = 4096;

/** A curve's inverse, as a table (curves in profiles only rise). */
export function inverseCurve(curve: Curve): Curve {
  if (curve.kind === 'gamma') return { kind: 'gamma', gamma: 1 / curve.gamma };
  const forward = Float32Array.from({ length: INVERSE_SIZE + 1 }, (_, i) =>
    curveAt(curve, i / INVERSE_SIZE),
  );
  const low = forward[0];
  const high = forward[INVERSE_SIZE];
  const rising = high >= low;
  const values = new Float32Array(INVERSE_SIZE + 1);
  let j = 0;
  for (let i = 0; i <= INVERSE_SIZE; i++) {
    const y = i / INVERSE_SIZE;
    // The first x whose value reaches y, then between it and the one before.
    const reach = (k: number) => (rising ? forward[k] >= y : forward[k] <= y);
    while (j < INVERSE_SIZE && !reach(j)) j++;
    if (j === 0) {
      values[i] = 0;
      continue;
    }
    const y0 = forward[j - 1];
    const y1 = forward[j];
    const t = y1 === y0 ? 0 : (y - y0) / (y1 - y0);
    values[i] = clamp01((j - 1 + Math.min(1, Math.max(0, t))) / INVERSE_SIZE);
  }
  return { kind: 'table', values };
}

/** A CLUT's outputs at `input` (0–1 each), multilinear between the points around it. */
export function clutAt(clut: Clut, input: ArrayLike<number>): number[] {
  const n = clut.grid.length;
  const { outputs, data, work } = clut;
  const base: number[] = [];
  const frac: number[] = [];
  const stride: number[] = new Array(n);
  let s = outputs;
  for (let i = n - 1; i >= 0; i--) {
    stride[i] = s;
    s *= clut.grid[i];
  }
  for (let i = 0; i < n; i++) {
    const at = clamp01(input[i]) * (clut.grid[i] - 1);
    const b = Math.min(clut.grid[i] - 2, Math.floor(at));
    base.push(Math.max(0, b));
    frac.push(clut.grid[i] > 1 ? at - Math.max(0, b) : 0);
  }
  const out = new Array(outputs).fill(0);
  for (let corner = 0; corner < 1 << n; corner++) {
    let weight = 1;
    let index = 0;
    for (let i = 0; i < n; i++) {
      const up = (corner >> i) & 1;
      weight *= up ? frac[i] : 1 - frac[i];
      index += (base[i] + (clut.grid[i] > 1 ? up : 0)) * stride[i];
    }
    if (!weight) continue;
    work?.(index);
    for (let o = 0; o < outputs; o++) out[o] += weight * data[index + o];
  }
  return out;
}

const applyCurves = (curves: Curve[] | undefined, values: number[]) =>
  curves ? values.map((v, i) => curveAt(curves[i], clamp01(v))) : values;

const applyMatrix = (matrix: number[] | undefined, [x, y, z]: number[]) =>
  matrix
    ? [
        matrix[0] * x + matrix[1] * y + matrix[2] * z + (matrix[9] ?? 0),
        matrix[3] * x + matrix[4] * y + matrix[5] * z + (matrix[10] ?? 0),
        matrix[6] * x + matrix[7] * y + matrix[8] * z + (matrix[11] ?? 0),
      ]
    : [x, y, z];

/** Runs a pipe on 0–1 values. */
export function runPipe(pipe: Pipe, input: ArrayLike<number>): number[] {
  let v = Array.from(input);
  if (pipe.direction === 'AToB') {
    v = applyCurves(pipe.a, v);
    if (pipe.clut) v = clutAt(pipe.clut, v);
    v = applyCurves(pipe.m, v);
    v = applyMatrix(pipe.matrix, v);
    return applyCurves(pipe.b, v);
  }
  v = applyCurves(pipe.b, v);
  v = applyMatrix(pipe.matrix, v);
  v = applyCurves(pipe.m, v);
  if (pipe.clut) v = clutAt(pipe.clut, v);
  return applyCurves(pipe.a, v);
}

/** XYZ as 16-bit tables code it: 1 + 32767/32768 at the top. */
export const XYZ_TOP = 65535 / 32768;

/** PCS XYZ from a pipe's 0–1 PCS side. */
export function pcsOfCoded(
  pcs: 'XYZ' | 'Lab',
  coding: Pipe['pcsCoding'],
  v: number[],
): number[] {
  if (pcs === 'XYZ') return v.map((c) => c * XYZ_TOP);
  const top = coding === 'legacy' ? 65535 / 65280 : 1;
  return xyzOfLab(
    v[0] * top * 100,
    v[1] * top * 255 - 128,
    v[2] * top * 255 - 128,
  );
}

/** A pipe's 0–1 PCS side from PCS XYZ. */
export function codedOfPcs(
  pcs: 'XYZ' | 'Lab',
  coding: Pipe['pcsCoding'],
  xyz: ArrayLike<number>,
): number[] {
  if (pcs === 'XYZ') return Array.from(xyz, (c) => clamp01(c / XYZ_TOP));
  const [L, a, b] = labOfXyz(Array.from(xyz));
  const top = coding === 'legacy' ? 65535 / 65280 : 1;
  return [
    clamp01(L / 100 / top),
    clamp01((a + 128) / 255 / top),
    clamp01((b + 128) / 255 / top),
  ];
}

/** The table for an intent: ICC's fallbacks when a profile has only some. */
export function tableFor(
  spec: ProfileSpec,
  direction: 'A2B' | 'B2A',
  intent: Intent,
): Pipe | undefined {
  const number = { perceptual: 0, relative: 1, absolute: 1, saturation: 2 }[
    intent
  ];
  const order = [number, 0, 1, 2];
  for (const n of order) {
    const table = spec.tables[`${direction}${n}` as TableTag];
    if (table) return table;
  }
  return undefined;
}

const MAT = (m: number[][]): Mat3 =>
  [
    m[0][0],
    m[1][0],
    m[2][0],
    m[0][1],
    m[1][1],
    m[2][1],
    m[0][2],
    m[1][2],
    m[2][2],
  ] as unknown as Mat3;

/** A spec ready to convert colors. */
export function colorProfile(spec: ProfileSpec): ColorProfile {
  const channels = CHANNELS[spec.model];
  const shaper = spec.shaper;
  const inverses = shaper?.curves.map(inverseCurve);
  const matrix = shaper?.primaries ? MAT(shaper.primaries) : null;
  const inverseMatrix = matrix ? inverse(matrix) : null;
  const cache = new Map<string, (v: ArrayLike<number>) => number[]>();
  const once = (
    key: string,
    make: () => (v: ArrayLike<number>) => number[],
  ) => {
    let fn = cache.get(key);
    if (!fn) {
      fn = make();
      cache.set(key, fn);
    }
    return fn;
  };
  return {
    spec,
    channels,
    toPcs: (intent) =>
      once(`to:${intent}`, () => {
        const table = tableFor(spec, 'A2B', intent);
        if (table)
          return (device) =>
            pcsOfCoded(spec.pcs, table.pcsCoding, runPipe(table, device));
        if (!shaper) throw new Error(`${spec.name} cannot convert to PCS.`);
        if (spec.model === 'gray') {
          return (device) => {
            const y = curveAt(shaper.curves[0], clamp01(device[0]));
            return D50.map((w) => w * y);
          };
        }
        return (device) =>
          transform(
            matrix as Mat3,
            [0, 1, 2].map((i) => curveAt(shaper.curves[i], clamp01(device[i]))),
          );
      }),
    fromPcs: (intent) =>
      once(`from:${intent}`, () => {
        const table = tableFor(spec, 'B2A', intent);
        if (table)
          return (xyz) =>
            runPipe(table, codedOfPcs(spec.pcs, table.pcsCoding, xyz)).map(
              clamp01,
            );
        if (!shaper || !inverses)
          throw new Error(`${spec.name} cannot convert from PCS.`);
        if (spec.model === 'gray') {
          return (xyz) => [curveAt(inverses[0], clamp01(xyz[1]))];
        }
        return (xyz) =>
          transform(inverseMatrix as Mat3, Array.from(xyz)).map((v, i) =>
            curveAt(inverses[i], clamp01(v)),
          );
      }),
  };
}
