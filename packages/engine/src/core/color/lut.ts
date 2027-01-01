/*
 * Color lookup tables. A `.cube` file (Adobe / Resolve) is kept as it is:
 * its own grid (up to Adobe's 256 points a side), its values in float32
 * (past 0–1 too) and the input range it covers (DOMAIN_MIN/MAX). A step
 * names the table as an asset (`lutAsset`), so the step stays small and
 * the table is never resampled or rounded (the user's decision,
 * 2026-10-23). Tables worked out from a function (`lutFromFunction`) are
 * the same kind of table. Pure.
 */

/** Points along each axis of a table worked out from a function: a common LUT size. */
export const LUT_GRID = 17;

/** The largest tables a file may hold: Adobe's 256³, and 1D curves of 65536. */
export const MAX_LUT_3D = 256;
export const MAX_LUT_1D = 65536;

/**
 * A color table: `size` points per axis (3D, red fastest) or per curve
 * (1D, point by point), RGB floats, unclipped; `min`–`max` is the input
 * range it covers, per channel.
 */
export type LutTable = {
  dimensions: 1 | 3;
  size: number;
  data: Float32Array;
  min: [number, number, number];
  max: [number, number, number];
};

/** A table read from a file, with the title it gives. */
export type ParsedLut = LutTable & { title: string };

/** Whether a byte is a space, a tab or a carriage return. */
const blank = (code: number) => code === 32 || code === 9 || code === 13;

/** Whether a byte starts a number: a digit, a sign or a point. */
const numeric = (code: number) =>
  (code >= 48 && code <= 57) || code === 45 || code === 43 || code === 46;

const POWERS = Array.from({ length: 23 }, (_, i) => 10 ** i);

/**
 * The number written in `bytes` from `from` to `to`, or NaN. Digits are
 * gathered as a whole number and divided once by a power of ten (both
 * exact in a double for the digits a table line has), so the value is the
 * same as `Number` gives; past 15 digits the rest no longer counts, far
 * below a float32's.
 */
function numberIn(bytes: Uint8Array, from: number, to: number): number {
  let at = from;
  let sign = 1;
  if (bytes[at] === 45 || bytes[at] === 43) {
    if (bytes[at] === 45) sign = -1;
    at++;
  }
  let whole = 0;
  let digits = 0;
  let scale = 0;
  let seen = false;
  let point = false;
  for (; at < to; at++) {
    const code = bytes[at];
    if (code >= 48 && code <= 57) {
      seen = true;
      if (digits < 15) {
        whole = whole * 10 + (code - 48);
        if (whole) digits++;
        if (point) scale++;
      } else if (!point) {
        scale--;
      }
    } else if (code === 46 && !point) {
      point = true;
    } else {
      break;
    }
  }
  if (!seen) return Number.NaN;
  if (at < to) {
    // An exponent, or something that isn't a number.
    if (bytes[at] !== 101 && bytes[at] !== 69) return Number.NaN;
    const text = String.fromCharCode(...bytes.subarray(at + 1, to));
    if (!/^[+-]?\d+$/.test(text)) return Number.NaN;
    scale -= Number(text);
  }
  const v =
    scale >= 0 && scale < POWERS.length
      ? whole / POWERS[scale]
      : scale < 0 && -scale < POWERS.length
        ? whole * POWERS[-scale]
        : whole * 10 ** -scale;
  return sign * v;
}

/**
 * Reads a `.cube` file, or throws a message people can read. A 256-point
 * table is 16.7 million lines, some 450 MB: give the file's bytes, read in
 * one pass straight into the table, never one string.
 */
export function parseCube(file: string | Uint8Array): ParsedLut {
  const bytes =
    typeof file === 'string' ? new TextEncoder().encode(file) : file;
  let title = '';
  let dimensions: 1 | 3 | 0 = 0;
  let size = 0;
  let min: [number, number, number] = [0, 0, 0];
  let max: [number, number, number] = [1, 1, 1];
  let data = new Float32Array(48);
  let count = 0;
  const put = (v: number) => {
    if (count === data.length) {
      const grown = new Float32Array(data.length * 2);
      grown.set(data);
      data = grown;
    }
    data[count++] = v;
  };
  let at = 0;
  while (at < bytes.length) {
    let end = bytes.indexOf(10, at);
    if (end < 0) end = bytes.length;
    let from = at;
    let to = end;
    at = end + 1;
    while (from < to && blank(bytes[from])) from++;
    while (to > from && blank(bytes[to - 1])) to--;
    if (from === to || bytes[from] === 35) continue;
    if (numeric(bytes[from])) {
      // A table line: three numbers.
      let numbers = 0;
      let p = from;
      while (p < to) {
        let q = p;
        while (q < to && !blank(bytes[q])) q++;
        const v = numberIn(bytes, p, q);
        if (numbers === 3 || !Number.isFinite(v)) {
          throw new Error('A table line is not three numbers.');
        }
        put(v);
        numbers++;
        p = q;
        while (p < to && blank(bytes[p])) p++;
      }
      if (numbers !== 3) throw new Error('A table line is not three numbers.');
      continue;
    }
    const line = new TextDecoder().decode(bytes.subarray(from, to));
    const [word, ...rest] = line.split(/\s+/);
    const key = word.toUpperCase();
    if (key === 'TITLE') {
      title = line.slice(5).trim().replace(/^"|"$/g, '');
    } else if (key === 'LUT_3D_SIZE' || key === 'LUT_1D_SIZE') {
      dimensions = key === 'LUT_3D_SIZE' ? 3 : 1;
      size = Number.parseInt(rest[0], 10);
      const limit = dimensions === 3 ? MAX_LUT_3D : MAX_LUT_1D;
      // Room for the whole table at once, when it may be that size.
      if (size >= 2 && size <= limit && count === 0) {
        data = new Float32Array((dimensions === 3 ? size ** 3 : size) * 3);
      }
    } else if (key === 'DOMAIN_MIN' || key === 'DOMAIN_MAX') {
      const triple = rest.slice(0, 3).map(Number) as [number, number, number];
      if (triple.length !== 3 || !triple.every(Number.isFinite)) {
        throw new Error(`The ${key} line is not three numbers.`);
      }
      if (key === 'DOMAIN_MIN') min = triple;
      else max = triple;
    }
    // Other keywords (LUT_IN_VIDEO_RANGE, …) don't change the colors here.
  }
  if (!dimensions) throw new Error('This is not a .cube file: no LUT size.');
  const limit = dimensions === 3 ? MAX_LUT_3D : MAX_LUT_1D;
  if (!(size >= 2 && size <= limit)) {
    throw new Error(`The LUT size ${size} is not supported.`);
  }
  const expected = (dimensions === 3 ? size ** 3 : size) * 3;
  if (count !== expected) {
    throw new Error(
      `The file has ${count / 3} colors; a size ${size} LUT needs ${expected / 3}.`,
    );
  }
  if (min.some((low, i) => !(max[i] > low))) {
    throw new Error('DOMAIN_MAX must be above DOMAIN_MIN.');
  }
  return {
    title,
    dimensions,
    size,
    data: data.length === count ? data : data.slice(0, count),
    min,
    max,
  };
}

/** A 3D table as a `.cube` file's text, as Photoshop and Resolve read it. */
export function cubeText(table: LutTable, title: string): string {
  const number = (v: number) => (Object.is(v, -0) ? 0 : v).toFixed(6);
  const lines = [
    `TITLE "${title.replace(/["\r\n]/g, ' ').trim()}"`,
    `LUT_3D_SIZE ${table.size}`,
    `DOMAIN_MIN ${table.min.map(number).join(' ')}`,
    `DOMAIN_MAX ${table.max.map(number).join(' ')}`,
  ];
  for (let i = 0; i < table.data.length; i += 3) {
    lines.push(
      `${number(table.data[i])} ${number(table.data[i + 1])} ${number(table.data[i + 2])}`,
    );
  }
  return `${lines.join('\n')}\n`;
}

/** Where `v` falls on a table's axis: the point below and how far past it. */
function along(v: number, low: number, high: number, last: number) {
  const x = Math.min(Math.max((v - low) / (high - low), 0), 1) * last;
  const i = Math.min(Math.floor(x), last - 1);
  return [i, x - i] as const;
}

/**
 * A color through the table (0–1 RGB in, floats out, unclipped): the 8
 * grid points around it blended (3D), or each channel along its curve
 * (1D). The input is read in the table's range; past it, its edge.
 */
export function sampleLut(
  table: LutTable,
  r: number,
  g: number,
  b: number,
): [number, number, number] {
  const { data, size, min, max } = table;
  const last = size - 1;
  if (table.dimensions === 1) {
    return [r, g, b].map((v, c) => {
      const [i, f] = along(v, min[c], max[c], last);
      return data[i * 3 + c] * (1 - f) + data[(i + 1) * 3 + c] * f;
    }) as [number, number, number];
  }
  const [r0, fr] = along(r, min[0], max[0], last);
  const [g0, fg] = along(g, min[1], max[1], last);
  const [b0, fb] = along(b, min[2], max[2], last);
  const out: [number, number, number] = [0, 0, 0];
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
  return out;
}

/** A 3D table of `size` points a side (over 0–1), from any color function on 0–1 RGB; nothing clipped. */
export function lutFromFunction(
  color: (r: number, g: number, b: number) => readonly number[],
  size = LUT_GRID,
): LutTable {
  const data = new Float32Array(size ** 3 * 3);
  const last = size - 1;
  let index = 0;
  for (let b = 0; b < size; b++) {
    for (let g = 0; g < size; g++) {
      for (let r = 0; r < size; r++) {
        const rgb = color(r / last, g / last, b / last);
        for (let c = 0; c < 3; c++) data[index++] = rgb[c];
      }
    }
  }
  return { dimensions: 3, size, data, min: [0, 0, 0], max: [1, 1, 1] };
}

/**
 * Recolors RGBA bytes in place through a table (the 8-bit engine): each
 * pixel as `sampleLut` reads it, rounded once. Where each level falls on
 * each axis is worked out once.
 */
export function applyLut(pixels: Uint8ClampedArray, table: LutTable) {
  const { data, size, min, max } = table;
  const last = size - 1;
  const base = [0, 1, 2].map(() => new Int32Array(256));
  const fraction = [0, 1, 2].map(() => new Float32Array(256));
  for (let c = 0; c < 3; c++) {
    for (let v = 0; v < 256; v++) {
      const [i, f] = along(v / 255, min[c], max[c], last);
      base[c][v] = i;
      fraction[c][v] = f;
    }
  }
  if (table.dimensions === 1) {
    for (let p = 0; p < pixels.length; p += 4) {
      for (let c = 0; c < 3; c++) {
        const v = pixels[p + c];
        const i = base[c][v] * 3 + c;
        const f = fraction[c][v];
        pixels[p + c] = (data[i] * (1 - f) + data[i + 3] * f) * 255;
      }
    }
    return;
  }
  const gStep = size * 3;
  const bStep = size * size * 3;
  for (let p = 0; p < pixels.length; p += 4) {
    const r = pixels[p];
    const g = pixels[p + 1];
    const b = pixels[p + 2];
    const fr = fraction[0][r];
    const fg = fraction[1][g];
    const fb = fraction[2][b];
    const o = (base[2][b] * size * size + base[1][g] * size + base[0][r]) * 3;
    for (let c = 0; c < 3; c++) {
      const i = o + c;
      const c00 = data[i] + (data[i + 3] - data[i]) * fr;
      const c10 =
        data[i + gStep] + (data[i + gStep + 3] - data[i + gStep]) * fr;
      const c01 =
        data[i + bStep] + (data[i + bStep + 3] - data[i + bStep]) * fr;
      const c11 =
        data[i + bStep + gStep] +
        (data[i + bStep + gStep + 3] - data[i + bStep + gStep]) * fr;
      const c0 = c00 + (c10 - c00) * fg;
      const c1 = c01 + (c11 - c01) * fg;
      pixels[p + c] = (c0 + (c1 - c0) * fb) * 255;
    }
  }
}

/* The table as an asset's file */

/** The media type of a table kept as an asset. */
export const LUT_FILE_TYPE = 'application/x-toollyst-lut';

const MAGIC = 'LUTF';
/** Magic, dimensions, size, then the range (six floats). */
const HEADER = 36;

/** A table as an asset's bytes: a small header, then its floats as they are. */
export function lutFileBytes(table: LutTable): Uint8Array {
  const bytes = new Uint8Array(HEADER + table.data.byteLength);
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < 4; i++) bytes[i] = MAGIC.charCodeAt(i);
  view.setUint32(4, table.dimensions, true);
  view.setUint32(8, table.size, true);
  [...table.min, ...table.max].forEach((v, i) => {
    view.setFloat32(12 + i * 4, v, true);
  });
  const floats = new Float32Array(bytes.buffer, HEADER, table.data.length);
  floats.set(table.data);
  return bytes;
}

/** The table an asset's bytes hold; null when they are not one. */
export function readLutFile(source: ArrayBuffer | Uint8Array): LutTable | null {
  const bytes = source instanceof Uint8Array ? source : new Uint8Array(source);
  if (bytes.length < HEADER) return null;
  for (let i = 0; i < 4; i++) {
    if (bytes[i] !== MAGIC.charCodeAt(i)) return null;
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const dimensions = view.getUint32(4, true);
  const size = view.getUint32(8, true);
  if (dimensions !== 1 && dimensions !== 3) return null;
  const limit = dimensions === 3 ? MAX_LUT_3D : MAX_LUT_1D;
  if (!(size >= 2 && size <= limit)) return null;
  const count = (dimensions === 3 ? size ** 3 : size) * 3;
  if (bytes.length !== HEADER + count * 4) return null;
  const range = Array.from({ length: 6 }, (_, i) =>
    view.getFloat32(12 + i * 4, true),
  );
  const min = range.slice(0, 3) as [number, number, number];
  const max = range.slice(3) as [number, number, number];
  if (min.some((low, i) => !(max[i] > low))) return null;
  // A copy, aligned, whatever buffer the bytes sit in.
  const data = new Float32Array(bytes.slice(HEADER).buffer);
  return { dimensions, size, data, min, max };
}

/** FNV-1a over bytes, from `seed`. */
function fnv(bytes: Uint8Array, seed: number) {
  let hash = seed;
  for (let i = 0; i < bytes.length; i++) {
    hash ^= bytes[i];
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

/** Whether an asset is a table: its id says so (`lutAsset`). */
export const isLutAsset = (id: string) => id.startsWith('lut-');

/**
 * A table as an asset: its file and an id named by what it holds, so the
 * same table is the same asset wherever it comes from.
 */
export function lutAsset(table: LutTable): { id: string; blob: Blob } {
  const bytes = lutFileBytes(table);
  return {
    id: `lut-${fnv(bytes, 0x811c9dc5)}${fnv(bytes, 0x01234567)}`,
    blob: new Blob([bytes as Uint8Array<ArrayBuffer>], { type: LUT_FILE_TYPE }),
  };
}
