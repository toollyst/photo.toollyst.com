import {
  D50,
  inverse,
  type Mat3,
  toSrgbSigned,
} from '../core/color/color-space';
import {
  type ColorProfile,
  type Curve,
  type Intent,
  inverseCurve,
  type Pipe,
  tableFor,
  wholeClut,
  XYZ_TOP,
} from './icc';
import { srgbProfile } from './profiles';
import { type ConvertOptions, pcsMapping } from './transform';

/*
 * A color conversion written out as numbers, so the GPU takes for each
 * pixel the same steps `colorProfile` and `colorTransform` take here:
 * a profile's curves, matrix and color tables (multilinear, as `clutAt`
 * reads them), the PCS's Lab coding, the rendering intent's scaling. A
 * program is ops one after another, then the tables they read; the shader
 * runs it (`render/gpu/color-program.ts`) and `runProgram` runs it on the
 * CPU the same way, op by op, so tests hold the two together. Nothing is
 * worked out into a grid of results first: the profiles' own tables are
 * all it reads. Pure.
 */

/** What each op is, as the shader numbers them. */
export const OP = {
  end: 0,
  /** n curves, each on a channel kept to 0–1: `CURVE_FLOATS` each. */
  curves: 1,
  /** 3 × 3, row by row, then an offset of 3. */
  matrix: 2,
  /** inputs, outputs, where its points start, then the points per input (4). */
  clut: 3,
  /** A pipe's 0–1 PCS side as PCS XYZ: is Lab, the coding's top. */
  pcsOfCoded: 4,
  /** PCS XYZ as a pipe's 0–1 PCS side: is Lab, the coding's top. */
  codedOfPcs: 5,
  /** PCS XYZ scaled, then offset, by channel (3 + 3). */
  mapping: 6,
  /** The first n channels kept to 0–1. */
  clamp: 7,
  /** Keeps the PCS XYZ as Lab, for `distance`. */
  saveLab: 8,
  /** The PCS XYZ's ΔE (CIE76) from the Lab kept, as the one channel. */
  distance: 9,
  /**
   * n curves for any number, as the working space carries them
   * (`extendedCurve`): mirrored below 0, the formula on above 1 (a table
   * along its last step). `CURVE_FLOATS` each.
   */
  extended: 10,
  /**
   * Linear sRGB as the working space carries it: sRGB's curve on the
   * first three channels, mirrored below 0 and the formula on above 1.
   */
  encodeWorking: 11,
} as const;

/** Floats per curve: its kind, then its numbers. */
export const CURVE_FLOATS = 9;
/** A curve's kind in a program. */
const KIND = { gamma: 0, para: 1, table: 2 } as const;
/** Where the ops start: after the number of channels the program gives. */
const FIRST_OP = 1;

const clamp01 = (v: number) => (v <= 0 ? 0 : v >= 1 ? 1 : v);

/** What a program is written with: each step as a profile or conversion takes it. */
export type ProgramSteps = {
  /** Device values to PCS XYZ, as `profile.toPcs(intent)`. */
  toPcs(profile: ColorProfile, intent: Intent): void;
  /** PCS XYZ to device values, as `profile.fromPcs(intent)`. */
  fromPcs(profile: ColorProfile, intent: Intent): void;
  /** Device values of one profile to another's, as `colorTransform`. */
  convert(from: ColorProfile, to: ColorProfile, options: ConvertOptions): void;
  /**
   * A working-space color (extended sRGB: any number) to PCS XYZ, never
   * clipped to sRGB first: a P3 or ProPhoto color, or light brighter than
   * white, comes into the next profile as what it is.
   */
  fromWorkingSpace(): void;
  /**
   * PCS XYZ to a working-space color, never clipped: a color the next
   * profile's gamut holds but sRGB doesn't comes out below 0 or past 1.
   */
  toWorkingSpace(): void;
  /** PCS XYZ from one profile's side to another's, as `colorTransform` moves it between them. */
  map(from: ColorProfile, to: ColorProfile, options: ConvertOptions): void;
  /** Keeps the PCS color now, for `distance`. */
  saveLab(): void;
  /** How far (ΔE) the PCS color now is from the one kept. */
  distance(): void;
};

/**
 * A program giving `outputs` channels (3, 4 for ink, or 1 for a distance)
 * from RGB (or ink: four channels in), written by `write`.
 */
export function colorProgram(
  outputs: number,
  write: (steps: ProgramSteps) => void,
): Float32Array {
  const ops: number[] = [outputs];
  /** Tables after the ops: where each op says it starts, filled in at the end. */
  const tables: { at: number; data: ArrayLike<number> }[] = [];

  const curves = (list: readonly Curve[], op: number = OP.curves) => {
    ops.push(op, list.length);
    for (const curve of list) {
      const numbers = new Array<number>(CURVE_FLOATS).fill(0);
      if (curve.kind === 'gamma') {
        numbers[0] = KIND.gamma;
        numbers[1] = curve.gamma;
      } else if (curve.kind === 'para') {
        const [g, a = 1, b = 0, c = 0, d = 0, e = 0, f = 0] = curve.params;
        numbers.splice(0, 9, KIND.para, curve.type, g, a, b, c, d, e, f);
      } else {
        numbers[0] = KIND.table;
        numbers[2] = curve.values.length;
      }
      const start = ops.length;
      ops.push(...numbers);
      if (curve.kind === 'table') {
        tables.push({ at: start + 1, data: curve.values });
      }
    }
  };
  const matrix = (m: readonly number[], offset = [0, 0, 0]) => {
    ops.push(OP.matrix, ...m.slice(0, 9), ...offset);
  };
  const pipe = (p: Pipe) => {
    const clut = () => {
      if (!p.clut) return;
      const { grid, outputs: out } = p.clut;
      const data = wholeClut(p.clut);
      if (grid.length > 4) {
        throw new Error('A color table of more than four inputs.');
      }
      ops.push(OP.clut, grid.length, out, -1);
      tables.push({ at: ops.length - 1, data });
      for (let i = 0; i < 4; i++) ops.push(grid[i] ?? 1);
    };
    const pipeMatrix = () => {
      if (p.matrix)
        matrix(
          p.matrix,
          [0, 1, 2].map((i) => p.matrix?.[9 + i] ?? 0),
        );
    };
    if (p.direction === 'AToB') {
      if (p.a) curves(p.a);
      clut();
      if (p.m) curves(p.m);
      pipeMatrix();
      if (p.b) curves(p.b);
      return;
    }
    if (p.b) curves(p.b);
    pipeMatrix();
    if (p.m) curves(p.m);
    clut();
    if (p.a) curves(p.a);
  };
  const coding = (op: number, pcs: 'XYZ' | 'Lab', coded: Pipe['pcsCoding']) =>
    ops.push(op, pcs === 'Lab' ? 1 : 0, coded === 'legacy' ? 65535 / 65280 : 1);
  const shaperOf = (profile: ColorProfile) => {
    const shaper = profile.spec.shaper;
    if (!shaper?.primaries || profile.spec.model !== 'rgb') {
      throw new Error(`${profile.spec.name} cannot convert here.`);
    }
    const p = shaper.primaries;
    // As `colorProfile` makes it: the primaries are its columns.
    const forward = [0, 1, 2].flatMap((row) => p.map((column) => column[row]));
    return { curves: shaper.curves, forward };
  };

  const steps: ProgramSteps = {
    toPcs(profile, intent) {
      const { spec } = profile;
      const pipeFor = tableFor(spec, 'A2B', intent);
      if (pipeFor) {
        pipe(pipeFor);
        coding(OP.pcsOfCoded, spec.pcs, pipeFor.pcsCoding);
        return;
      }
      const shaper = shaperOf(profile);
      curves(shaper.curves);
      matrix(shaper.forward);
    },
    fromPcs(profile, intent) {
      const { spec } = profile;
      const pipeFor = tableFor(spec, 'B2A', intent);
      if (pipeFor) {
        coding(OP.codedOfPcs, spec.pcs, pipeFor.pcsCoding);
        pipe(pipeFor);
        ops.push(OP.clamp, profile.channels);
        return;
      }
      const shaper = shaperOf(profile);
      matrix(inverse(shaper.forward as unknown as Mat3));
      curves(shaper.curves.map(inverseCurve));
    },
    convert(from, to, options) {
      steps.toPcs(from, options.intent);
      steps.map(from, to, options);
      steps.fromPcs(to, options.intent);
    },
    fromWorkingSpace() {
      const shaper = shaperOf(srgbProfile());
      curves(shaper.curves, OP.extended);
      matrix(shaper.forward);
    },
    toWorkingSpace() {
      const shaper = shaperOf(srgbProfile());
      matrix(inverse(shaper.forward as unknown as Mat3));
      ops.push(OP.encodeWorking);
    },
    map(from, to, options) {
      const mapping = pcsMapping(from, to, options);
      if (mapping) ops.push(OP.mapping, ...mapping.scale, ...mapping.offset);
    },
    saveLab() {
      ops.push(OP.saveLab);
    },
    distance() {
      ops.push(OP.distance);
    },
  };
  write(steps);
  ops.push(OP.end);

  let length = ops.length;
  for (const t of tables) {
    ops[t.at] = length;
    length += t.data.length;
  }
  const program = new Float32Array(length);
  program.set(ops);
  for (const t of tables) program.set(t.data, ops[t.at]);
  return program;
}

/* The CPU's run of a program: the shader's steps, one by one. */

/** A curve's value at `x` (kept to 0–1), as `curveAt`. */
function curveIn(program: Float32Array, at: number, x: number): number {
  const kind = program[at];
  if (kind === KIND.gamma) return x <= 0 ? 0 : x ** program[at + 1];
  if (kind === KIND.table) {
    const start = program[at + 1];
    const count = program[at + 2];
    if (count === 0) return x;
    if (count === 1) return program[start];
    const along = x * (count - 1);
    const i = Math.min(count - 2, Math.floor(along));
    const a = program[start + i];
    return a + (program[start + i + 1] - a) * (along - i);
  }
  const type = program[at + 1];
  const [g, a, b, c, d, e, f] = program.subarray(at + 2, at + 9);
  const power = (v: number) => (v > 0 ? v ** g : 0);
  switch (type) {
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

/** A curve's value at any `x`, as `extendedCurve` carries it on. */
function extendedIn(program: Float32Array, at: number, x: number): number {
  const along = Math.abs(x);
  let y: number;
  const count = program[at + 2];
  if (program[at] === KIND.table && count > 1 && along > 1) {
    const start = program[at + 1];
    const last = program[start + count - 1];
    const slope = (last - program[start + count - 2]) * (count - 1);
    y = last + (along - 1) * slope;
  } else {
    y = curveIn(program, at, along);
  }
  return x < 0 ? -y : y;
}

/** A color table's outputs between the points around `v`, as `clutAt`. */
function clutIn(program: Float32Array, at: number, v: number[]) {
  const inputs = program[at + 1];
  const outputs = program[at + 2];
  const start = program[at + 3];
  const base = [0, 0, 0, 0];
  const frac = [0, 0, 0, 0];
  const stride = [0, 0, 0, 0];
  let s = outputs;
  for (let i = inputs - 1; i >= 0; i--) {
    stride[i] = s;
    s *= program[at + 4 + i];
  }
  for (let i = 0; i < inputs; i++) {
    const grid = program[at + 4 + i];
    const along = clamp01(v[i]) * (grid - 1);
    const b = Math.max(0, Math.min(grid - 2, Math.floor(along)));
    base[i] = b;
    frac[i] = grid > 1 ? along - b : 0;
  }
  const out = [0, 0, 0, 0];
  for (let corner = 0; corner < 1 << inputs; corner++) {
    let weight = 1;
    let index = start;
    for (let i = 0; i < inputs; i++) {
      const up = (corner >> i) & 1;
      weight *= up ? frac[i] : 1 - frac[i];
      const step = program[at + 4 + i] > 1 ? up : 0;
      index += (base[i] + step) * stride[i];
    }
    if (!weight) continue;
    for (let o = 0; o < outputs; o++) out[o] += weight * program[index + o];
  }
  for (let o = 0; o < 4; o++) v[o] = out[o];
}

const labCurve = (t: number) =>
  t > 216 / 24389 ? Math.cbrt(t) : ((24389 / 27) * t + 16) / 116;
const labCurveInverse = (f: number) =>
  f ** 3 > 216 / 24389 ? f ** 3 : (116 * f - 16) / (24389 / 27);

/** D50 XYZ as CIELAB, as `labOfXyz`. */
function labOf(v: number[]): number[] {
  const [fx, fy, fz] = [0, 1, 2].map((i) => labCurve(v[i] / D50[i]));
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

/**
 * A program's channels for an RGB color (any number), into `out`: what
 * the shader works out for the pixel, in doubles.
 */
export const runProgram = (
  program: Float32Array,
  r: number,
  g: number,
  b: number,
  out: number[] = [0, 0, 0],
): number[] => runProgramOn(program, [r, g, b, 0], out);

/**
 * A program's channels for up to four channels in (ink's C, M, Y, K), into
 * `out`: what the shader's `run_program4` works out, in doubles.
 */
export function runProgramOn(
  program: Float32Array,
  input: readonly number[],
  out: number[] = [0, 0, 0],
): number[] {
  const v = [input[0] ?? 0, input[1] ?? 0, input[2] ?? 0, input[3] ?? 0];
  let saved = [0, 0, 0];
  let at = FIRST_OP;
  for (;;) {
    const op = program[at];
    if (op === OP.end) break;
    if (op === OP.curves) {
      const n = program[at + 1];
      for (let i = 0; i < n; i++) {
        v[i] = curveIn(program, at + 2 + i * CURVE_FLOATS, clamp01(v[i]));
      }
      at += 2 + n * CURVE_FLOATS;
    } else if (op === OP.extended) {
      const n = program[at + 1];
      for (let i = 0; i < n; i++) {
        v[i] = extendedIn(program, at + 2 + i * CURVE_FLOATS, v[i]);
      }
      at += 2 + n * CURVE_FLOATS;
    } else if (op === OP.matrix) {
      const m = program.subarray(at + 1, at + 13);
      const [x, y, z] = v;
      v[0] = m[0] * x + m[1] * y + m[2] * z + m[9];
      v[1] = m[3] * x + m[4] * y + m[5] * z + m[10];
      v[2] = m[6] * x + m[7] * y + m[8] * z + m[11];
      at += 13;
    } else if (op === OP.clut) {
      clutIn(program, at, v);
      at += 8;
    } else if (op === OP.pcsOfCoded) {
      const top = program[at + 2];
      if (program[at + 1]) {
        const fy = (v[0] * top * 100 + 16) / 116;
        const fx = fy + (v[1] * top * 255 - 128) / 500;
        const fz = fy - (v[2] * top * 255 - 128) / 200;
        [fx, fy, fz].forEach((f, i) => {
          v[i] = labCurveInverse(f) * D50[i];
        });
      } else {
        for (let i = 0; i < 3; i++) v[i] *= XYZ_TOP;
      }
      at += 3;
    } else if (op === OP.codedOfPcs) {
      const top = program[at + 2];
      if (program[at + 1]) {
        const [L, a, bb] = labOf(v);
        v[0] = clamp01(L / 100 / top);
        v[1] = clamp01((a + 128) / 255 / top);
        v[2] = clamp01((bb + 128) / 255 / top);
      } else {
        for (let i = 0; i < 3; i++) v[i] = clamp01(v[i] / XYZ_TOP);
      }
      at += 3;
    } else if (op === OP.mapping) {
      for (let i = 0; i < 3; i++) {
        v[i] = v[i] * program[at + 1 + i] + program[at + 4 + i];
      }
      at += 7;
    } else if (op === OP.clamp) {
      for (let i = 0; i < program[at + 1]; i++) v[i] = clamp01(v[i]);
      at += 2;
    } else if (op === OP.encodeWorking) {
      for (let i = 0; i < 3; i++) v[i] = toSrgbSigned(v[i]);
      at += 1;
    } else if (op === OP.saveLab) {
      saved = labOf(v);
      at += 1;
    } else if (op === OP.distance) {
      const lab = labOf(v);
      v[0] = Math.hypot(
        lab[0] - saved[0],
        lab[1] - saved[1],
        lab[2] - saved[2],
      );
      v[1] = 0;
      v[2] = 0;
      at += 1;
    } else {
      throw new Error(`A color program with an unknown step (${op}).`);
    }
  }
  for (let i = 0; i < program[0]; i++) out[i] = v[i];
  return out;
}
