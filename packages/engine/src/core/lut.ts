/*
 * Color lookup tables. A `.cube` file (Adobe / Resolve) is read, resampled to
 * a small fixed grid and kept as base64 bytes, so a step stays a few KB and
 * can be stored, undone and shared like any other value.
 */

/** Points along each axis of a stored table: a common LUT size, ~20 KB. */
export const LUT_GRID = 17;
const CELLS = LUT_GRID ** 3;
export const LUT_BYTES = CELLS * 3;

/** A table read from a file: `size` points per axis, RGB floats, red fastest. */
export type ParsedLut = {
  title: string;
  /** 3 for a 3D table; 1 for per-channel curves. */
  dimensions: 1 | 3;
  size: number;
  data: Float32Array;
  min: [number, number, number];
  max: [number, number, number];
};

const LIMIT_3D = 129;
const LIMIT_1D = 65536;

/** Reads a `.cube` file, or throws a message people can read. */
export function parseCube(text: string): ParsedLut {
  let title = '';
  let dimensions: 1 | 3 | 0 = 0;
  let size = 0;
  let min: [number, number, number] = [0, 0, 0];
  let max: [number, number, number] = [1, 1, 1];
  const values: number[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const [word, ...rest] = line.split(/\s+/);
    const key = word.toUpperCase();
    if (key === 'TITLE') {
      title = line.slice(5).trim().replace(/^"|"$/g, '');
    } else if (key === 'LUT_3D_SIZE' || key === 'LUT_1D_SIZE') {
      dimensions = key === 'LUT_3D_SIZE' ? 3 : 1;
      size = Number.parseInt(rest[0], 10);
    } else if (key === 'DOMAIN_MIN' || key === 'DOMAIN_MAX') {
      const triple = rest.slice(0, 3).map(Number) as [number, number, number];
      if (triple.length !== 3 || !triple.every(Number.isFinite)) {
        throw new Error(`The ${key} line is not three numbers.`);
      }
      if (key === 'DOMAIN_MIN') min = triple;
      else max = triple;
    } else if (/^[-+.\d]/.test(word)) {
      const triple = [word, ...rest].slice(0, 3).map(Number);
      if (triple.length !== 3 || !triple.every(Number.isFinite)) {
        throw new Error('A table line is not three numbers.');
      }
      values.push(...triple);
    }
    // Other keywords (LUT_IN_VIDEO_RANGE, …) don't change the colors here.
  }
  if (!dimensions) throw new Error('This is not a .cube file: no LUT size.');
  const limit = dimensions === 3 ? LIMIT_3D : LIMIT_1D;
  if (!(size >= 2 && size <= limit)) {
    throw new Error(`The LUT size ${size} is not supported.`);
  }
  const expected = (dimensions === 3 ? size ** 3 : size) * 3;
  if (values.length !== expected) {
    throw new Error(
      `The file has ${values.length / 3} colors; a size ${size} LUT needs ${expected / 3}.`,
    );
  }
  if (min.some((low, i) => !(max[i] > low))) {
    throw new Error('DOMAIN_MAX must be above DOMAIN_MIN.');
  }
  return {
    title,
    dimensions,
    size,
    data: Float32Array.from(values),
    min,
    max,
  };
}

/** Trilinear lookup in a table of `size` points per axis, red fastest. */
function sample3d(
  data: ArrayLike<number>,
  size: number,
  r: number,
  g: number,
  b: number,
  out: number[],
) {
  const last = size - 1;
  const at = (v: number) => {
    const x = Math.min(Math.max(v, 0), 1) * last;
    const i = Math.min(Math.floor(x), last - 1);
    return [i, x - i] as const;
  };
  const [r0, fr] = at(r);
  const [g0, fg] = at(g);
  const [b0, fb] = at(b);
  for (let c = 0; c < 3; c++) {
    const v = (dr: number, dg: number, db: number) =>
      data[((b0 + db) * size * size + (g0 + dg) * size + (r0 + dr)) * 3 + c];
    const c00 = v(0, 0, 0) * (1 - fr) + v(1, 0, 0) * fr;
    const c10 = v(0, 1, 0) * (1 - fr) + v(1, 1, 0) * fr;
    const c01 = v(0, 0, 1) * (1 - fr) + v(1, 0, 1) * fr;
    const c11 = v(0, 1, 1) * (1 - fr) + v(1, 1, 1) * fr;
    const c0 = c00 * (1 - fg) + c10 * fg;
    const c1 = c01 * (1 - fg) + c11 * fg;
    out[c] = c0 * (1 - fb) + c1 * fb;
  }
}

/** Linear lookup in one channel of a 1D table. */
function sample1d(lut: ParsedLut, channel: number, v: number) {
  const last = lut.size - 1;
  const x = Math.min(Math.max(v, 0), 1) * last;
  const i = Math.min(Math.floor(x), last - 1);
  const f = x - i;
  return (
    lut.data[i * 3 + channel] * (1 - f) + lut.data[(i + 1) * 3 + channel] * f
  );
}

/** A table on the stored grid, as bytes, from any color function on 0–1 RGB. */
export function lutFromFunction(
  color: (r: number, g: number, b: number) => readonly number[],
): Uint8Array {
  const bytes = new Uint8Array(LUT_BYTES);
  const last = LUT_GRID - 1;
  let index = 0;
  for (let b = 0; b < LUT_GRID; b++) {
    for (let g = 0; g < LUT_GRID; g++) {
      for (let r = 0; r < LUT_GRID; r++) {
        const rgb = color(r / last, g / last, b / last);
        for (let c = 0; c < 3; c++) {
          bytes[index++] = Math.round(Math.min(Math.max(rgb[c], 0), 1) * 255);
        }
      }
    }
  }
  return bytes;
}

/** A parsed file on the stored grid. */
export function resampleLut(lut: ParsedLut): Uint8Array {
  const out = [0, 0, 0];
  const domain = (v: number, c: number) =>
    (lut.min[c] + v * (lut.max[c] - lut.min[c]) - lut.min[c]) /
    (lut.max[c] - lut.min[c]);
  return lutFromFunction((r, g, b) => {
    const [x, y, z] = [domain(r, 0), domain(g, 1), domain(b, 2)];
    if (lut.dimensions === 1) {
      return [sample1d(lut, 0, x), sample1d(lut, 1, y), sample1d(lut, 2, z)];
    }
    sample3d(lut.data, lut.size, x, y, z, out);
    return out;
  });
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** Bytes as base64, without relying on btoa (not in every worker runtime). */
export function encodeLut(bytes: Uint8Array): string {
  let text = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const n =
      (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    text +=
      B64[(n >> 18) & 63] +
      B64[(n >> 12) & 63] +
      (i + 1 < bytes.length ? B64[(n >> 6) & 63] : '=') +
      (i + 2 < bytes.length ? B64[n & 63] : '=');
  }
  return text;
}

/** The stored bytes, or null when the text isn't a table on the stored grid. */
export function decodeLut(text: string): Uint8Array | null {
  if (text.length !== Math.ceil(LUT_BYTES / 3) * 4) return null;
  const bytes = new Uint8Array(LUT_BYTES);
  let j = 0;
  for (let i = 0; i < text.length; i += 4) {
    let n = 0;
    for (let k = 0; k < 4; k++) {
      const ch = text[i + k];
      const v = ch === '=' ? 0 : B64.indexOf(ch);
      if (v < 0) return null;
      n = (n << 6) | v;
    }
    for (const shift of [16, 8, 0]) {
      if (j < LUT_BYTES) bytes[j++] = (n >> shift) & 255;
    }
  }
  return bytes;
}

/**
 * Recolors RGBA pixels in place through a stored table: each pixel blends the
 * 8 grid points around it. Grid positions per level are worked out once.
 */
export function applyLut(pixels: Uint8ClampedArray, bytes: Uint8Array) {
  const n = LUT_GRID;
  const last = n - 1;
  const base = new Int32Array(256);
  const fraction = new Float32Array(256);
  for (let v = 0; v < 256; v++) {
    const x = (v / 255) * last;
    const i = Math.min(Math.floor(x), last - 1);
    base[v] = i;
    fraction[v] = x - i;
  }
  const gStep = n * 3;
  const bStep = n * n * 3;
  for (let p = 0; p < pixels.length; p += 4) {
    const r = pixels[p];
    const g = pixels[p + 1];
    const b = pixels[p + 2];
    const fr = fraction[r];
    const fg = fraction[g];
    const fb = fraction[b];
    const o = (base[b] * n * n + base[g] * n + base[r]) * 3;
    for (let c = 0; c < 3; c++) {
      const i = o + c;
      const c00 = bytes[i] + (bytes[i + 3] - bytes[i]) * fr;
      const c10 =
        bytes[i + gStep] + (bytes[i + gStep + 3] - bytes[i + gStep]) * fr;
      const c01 =
        bytes[i + bStep] + (bytes[i + bStep + 3] - bytes[i + bStep]) * fr;
      const c11 =
        bytes[i + bStep + gStep] +
        (bytes[i + bStep + gStep + 3] - bytes[i + bStep + gStep]) * fr;
      const c0 = c00 + (c10 - c00) * fg;
      const c1 = c01 + (c11 - c01) * fg;
      pixels[p + c] = c0 + (c1 - c0) * fb;
    }
  }
}
