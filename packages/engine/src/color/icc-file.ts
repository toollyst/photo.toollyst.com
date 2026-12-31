import { D50 } from '../core/color/color-space';
import {
  type Clut,
  type ColorModel,
  type Curve,
  curveAt,
  type Intent,
  type Pipe,
  type ProfileSpec,
  type TableTag,
  wholeClut,
} from './icc';

/*
 * ICC profile files (.icc, .icm, and the ones inside JPEG, PNG, TIFF and
 * PSD files): read into a `ProfileSpec`, and a spec written as a version 2
 * profile any program reads (matrix and curves, or 16-bit tables). Reads
 * versions 2 and 4: matrix/TRC, curv, para, lut8, lut16, lutAtoB, lutBtoA.
 */

const SPACES: Record<string, ColorModel> = {
  'RGB ': 'rgb',
  CMYK: 'cmyk',
  GRAY: 'gray',
  'Lab ': 'lab',
};

const CLASSES = ['mntr', 'prtr', 'scnr', 'spac', 'abst'] as const;

const INTENT_OF: Intent[] = [
  'perceptual',
  'relative',
  'saturation',
  'absolute',
];

class Reader {
  readonly view: DataView;
  constructor(readonly bytes: Uint8Array) {
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }
  sig(at: number) {
    return String.fromCharCode(...this.bytes.subarray(at, at + 4));
  }
  u8(at: number) {
    return this.view.getUint8(at);
  }
  u16(at: number) {
    return this.view.getUint16(at);
  }
  u32(at: number) {
    return this.view.getUint32(at);
  }
  s15(at: number) {
    return this.view.getInt32(at) / 65536;
  }
  ascii(at: number, length: number) {
    let text = '';
    for (let i = 0; i < length; i++) {
      const c = this.bytes[at + i];
      if (!c) break;
      text += String.fromCharCode(c);
    }
    return text;
  }
}

const fail = (why: string): never => {
  throw new Error(why);
};

/** A curv or para element at `at`, and where it ends (4-byte aligned). */
function readCurve(r: Reader, at: number): { curve: Curve; end: number } {
  const type = r.sig(at);
  if (type === 'curv') {
    const count = r.u32(at + 8);
    const end = at + 12 + count * 2;
    if (count === 0)
      return { curve: { kind: 'gamma', gamma: 1 }, end: align(end) };
    if (count === 1)
      return {
        curve: { kind: 'gamma', gamma: r.u16(at + 12) / 256 },
        end: align(end),
      };
    const values = new Float32Array(count);
    for (let i = 0; i < count; i++) values[i] = r.u16(at + 12 + i * 2) / 65535;
    return { curve: { kind: 'table', values }, end: align(end) };
  }
  if (type === 'para') {
    const kind = r.u16(at + 8) as 0 | 1 | 2 | 3 | 4;
    const counts = [1, 3, 4, 5, 7];
    const n = counts[kind] ?? fail('This profile has a curve it cannot read.');
    const params = Array.from({ length: n }, (_, i) => r.s15(at + 12 + i * 4));
    return {
      curve: { kind: 'para', type: kind, params },
      end: align(at + 12 + n * 4),
    };
  }
  return fail('This profile has a curve it cannot read.');
}

const align = (at: number) => (at + 3) & ~3;

function readCurves(r: Reader, at: number, n: number) {
  const curves: Curve[] = [];
  let next = at;
  for (let i = 0; i < n; i++) {
    const { curve, end } = readCurve(r, next);
    curves.push(curve);
    next = end;
  }
  return curves;
}

const tableCurves = (
  r: Reader,
  at: number,
  channels: number,
  entries: number,
  bytes: 1 | 2,
) =>
  Array.from({ length: channels }, (_, c): Curve => {
    const values = new Float32Array(entries);
    for (let i = 0; i < entries; i++) {
      const p = at + (c * entries + i) * bytes;
      values[i] = bytes === 1 ? r.u8(p) / 255 : r.u16(p) / 65535;
    }
    return { kind: 'table', values };
  });

function readGrid(
  r: Reader,
  at: number,
  grid: number[],
  outputs: number,
  bytes: 1 | 2,
): Clut {
  const count = grid.reduce((a, b) => a * b, 1) * outputs;
  const data = new Float32Array(count);
  for (let i = 0; i < count; i++)
    data[i] = bytes === 1 ? r.u8(at + i) / 255 : r.u16(at + i * 2) / 65535;
  return { grid, outputs, data };
}

const isIdentity = (m: number[]) =>
  m.every((v, i) => Math.abs(v - (i % 4 === 0 ? 1 : 0)) < 1e-6);

/** lut8 / lut16 as a pipe. */
function readLutN(r: Reader, at: number, direction: Pipe['direction']): Pipe {
  const bytes = r.sig(at) === 'mft1' ? 1 : 2;
  const inputs = r.u8(at + 8);
  const outputs = r.u8(at + 9);
  const points = r.u8(at + 10);
  const matrix = Array.from({ length: 9 }, (_, i) => r.s15(at + 12 + i * 4));
  let p = at + 48;
  let inEntries = 256;
  let outEntries = 256;
  if (bytes === 2) {
    inEntries = r.u16(at + 48);
    outEntries = r.u16(at + 50);
    p = at + 52;
  }
  const inCurves = tableCurves(r, p, inputs, inEntries, bytes);
  p += inputs * inEntries * bytes;
  const grid = new Array(inputs).fill(points);
  const clut = readGrid(r, p, grid, outputs, bytes);
  p += clut.data.length * bytes;
  const outCurves = tableCurves(r, p, outputs, outEntries, bytes);
  const coding = bytes === 2 ? 'legacy' : 'v4';
  if (direction === 'AToB')
    return { direction, a: inCurves, clut, b: outCurves, pcsCoding: coding };
  return {
    direction,
    ...(inputs === 3 && !isIdentity(matrix)
      ? { matrix: [...matrix, 0, 0, 0] }
      : {}),
    m: inCurves,
    clut,
    a: outCurves,
    pcsCoding: coding,
  };
}

/** lutAtoB / lutBtoA as a pipe. */
function readLutAB(r: Reader, at: number, direction: Pipe['direction']): Pipe {
  const inputs = r.u8(at + 8);
  const outputs = r.u8(at + 9);
  const offset = (k: number) => r.u32(at + 12 + k * 4);
  const [bAt, matrixAt, mAt, clutAt, aAt] = [0, 1, 2, 3, 4].map(offset);
  const pcsSide = direction === 'AToB' ? outputs : inputs;
  const deviceSide = direction === 'AToB' ? inputs : outputs;
  const pipe: Pipe = { direction, pcsCoding: 'v4' };
  if (bAt) pipe.b = readCurves(r, at + bAt, pcsSide);
  if (matrixAt)
    pipe.matrix = Array.from({ length: 12 }, (_, i) =>
      r.s15(at + matrixAt + i * 4),
    );
  if (mAt) pipe.m = readCurves(r, at + mAt, pcsSide);
  if (clutAt) {
    const p = at + clutAt;
    const grid = Array.from({ length: inputs }, (_, i) => r.u8(p + i));
    const precision = r.u8(p + 16) as 1 | 2;
    pipe.clut = readGrid(r, p + 20, grid, outputs, precision);
  }
  if (aAt) pipe.a = readCurves(r, at + aAt, deviceSide);
  return pipe;
}

function readText(r: Reader, at: number, size: number): string {
  const type = r.sig(at);
  if (type === 'desc') return r.ascii(at + 12, r.u32(at + 8));
  if (type === 'text') return r.ascii(at + 8, size - 8);
  if (type === 'mluc') {
    const records = r.u32(at + 8);
    if (!records) return '';
    const length = r.u32(at + 20);
    const offset = r.u32(at + 24);
    let text = '';
    for (let i = 0; i < length; i += 2)
      text += String.fromCharCode(r.u16(at + offset + i));
    return text.replace(/\0+$/, '');
  }
  return '';
}

/** Reads an ICC profile, or throws a sentence people can read. */
export function readIcc(bytes: Uint8Array): ProfileSpec {
  if (bytes.length < 132) fail('This is not an ICC profile.');
  const r = new Reader(bytes);
  if (r.sig(36) !== 'acsp') fail('This is not an ICC profile.');
  const model =
    SPACES[r.sig(16)] ??
    fail(`Profiles for ${r.sig(16).trim()} colors are not supported.`);
  const deviceClass = r.sig(12) as ProfileSpec['deviceClass'];
  if (!CLASSES.includes(deviceClass as (typeof CLASSES)[number]))
    fail('Device links and named color profiles are not supported.');
  const pcs = r.sig(20) === 'Lab ' ? 'Lab' : 'XYZ';
  const tags = new Map<string, { at: number; size: number }>();
  const count = r.u32(128);
  for (let i = 0; i < count; i++) {
    const p = 132 + i * 12;
    tags.set(r.sig(p), { at: r.u32(p + 4), size: r.u32(p + 8) });
  }
  const xyz = (sig: string) => {
    const tag = tags.get(sig);
    return tag ? [0, 1, 2].map((i) => r.s15(tag.at + 8 + i * 4)) : undefined;
  };
  const spec: ProfileSpec = {
    name: '',
    deviceClass,
    model,
    pcs,
    white: xyz('wtpt') ?? [...D50],
    tables: {},
    intent: INTENT_OF[r.u32(64) & 3],
  };
  if (bytes[8] === 4) spec.version = 4;
  const black = xyz('bkpt');
  if (black) spec.black = black;
  const desc = tags.get('desc');
  spec.name = (desc && readText(r, desc.at, desc.size)) || 'Profile';
  const cprt = tags.get('cprt');
  if (cprt) spec.copyright = readText(r, cprt.at, cprt.size);
  for (const sig of [
    'A2B0',
    'A2B1',
    'A2B2',
    'B2A0',
    'B2A1',
    'B2A2',
  ] as TableTag[]) {
    const tag = tags.get(sig);
    if (!tag) continue;
    const direction = sig.startsWith('A') ? 'AToB' : 'BToA';
    const type = r.sig(tag.at);
    if (type === 'mft1' || type === 'mft2')
      spec.tables[sig] = readLutN(r, tag.at, direction);
    else if (type === 'mAB ' || type === 'mBA ')
      spec.tables[sig] = readLutAB(r, tag.at, direction);
  }
  if (model === 'gray' && tags.has('kTRC')) {
    spec.shaper = {
      curves: [readCurve(r, (tags.get('kTRC') as { at: number }).at).curve],
    };
  } else if (model === 'rgb' && tags.has('rTRC') && tags.has('rXYZ')) {
    spec.shaper = {
      primaries: ['rXYZ', 'gXYZ', 'bXYZ'].map(
        (sig) => xyz(sig) ?? fail('This profile is missing a primary.'),
      ),
      curves: ['rTRC', 'gTRC', 'bTRC'].map((sig) => {
        const tag = tags.get(sig) ?? fail('This profile is missing a curve.');
        return readCurve(r, tag.at).curve;
      }),
    };
  }
  if (!spec.shaper && !spec.tables.A2B0 && !spec.tables.A2B1)
    fail('This profile has nothing to convert colors with.');
  return spec;
}

/** An ICC profile with only the tags named, each as it was to the last bit. */
export function iccOf(
  bytes: Uint8Array,
  wanted: ReadonlySet<string>,
): Uint8Array {
  const r = new Reader(bytes);
  const tags = Array.from({ length: r.u32(128) }, (_, i) => {
    const p = 132 + i * 12;
    return { sig: r.sig(p), at: r.u32(p + 4), size: r.u32(p + 8) };
  }).filter(({ sig }) => wanted.has(sig));
  let end = 132 + tags.length * 12;
  // Tags that share their data go on sharing it.
  const placed = new Map<string, number>();
  for (const { at, size } of tags) {
    const key = `${at}:${size}`;
    if (placed.has(key)) continue;
    placed.set(key, end);
    end += Math.ceil(size / 4) * 4;
  }
  const out = new Uint8Array(end);
  const view = new DataView(out.buffer);
  out.set(bytes.subarray(0, 128));
  // The size is now another; a profile's own id was of all it held.
  view.setUint32(0, end);
  out.fill(0, 84, 100);
  view.setUint32(128, tags.length);
  tags.forEach(({ sig, at, size }, i) => {
    const p = 132 + i * 12;
    const to = placed.get(`${at}:${size}`) as number;
    for (let c = 0; c < 4; c++) out[p + c] = sig.charCodeAt(c);
    view.setUint32(p + 4, to);
    view.setUint32(p + 8, size);
    out.set(bytes.subarray(at, at + size), to);
  });
  return out;
}

class Writer {
  bytes: number[] = [];
  get at() {
    return this.bytes.length;
  }
  sig(s: string) {
    for (let i = 0; i < 4; i++) this.bytes.push(s.charCodeAt(i) || 32);
  }
  u8(v: number) {
    this.bytes.push(v & 255);
  }
  u16(v: number) {
    this.bytes.push((v >> 8) & 255, v & 255);
  }
  u32(v: number) {
    this.bytes.push((v >>> 24) & 255, (v >> 16) & 255, (v >> 8) & 255, v & 255);
  }
  s15(v: number) {
    this.u32(Math.round(v * 65536) | 0);
  }
  pad() {
    while (this.bytes.length % 4) this.bytes.push(0);
  }
}

const toU16 = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 65535);

/** A curve as 16-bit table entries. */
function curveEntries(curve: Curve | undefined, size: number): number[] {
  if (!curve) return [0, 65535];
  if (curve.kind === 'table' && curve.values.length >= 2)
    return Array.from(curve.values, toU16);
  return Array.from({ length: size }, (_, i) =>
    toU16(curveAt(curve, i / (size - 1))),
  );
}

function writeCurv(w: Writer, curve: Curve) {
  w.sig('curv');
  w.u32(0);
  if (curve.kind === 'gamma') {
    w.u32(1);
    w.u16(Math.round(curve.gamma * 256));
  } else {
    const entries = curveEntries(curve, 1024);
    w.u32(entries.length);
    for (const e of entries) w.u16(e);
  }
}

const identityCurves = (n: number): Curve[] =>
  Array.from({ length: n }, () => ({ kind: 'gamma', gamma: 1 }));

/** A pipe as lut16 (it must have that shape: curves, a CLUT, curves, and in BToA a 3 × 3 matrix). */
function writeLut16(w: Writer, pipe: Pipe) {
  const clut =
    pipe.clut ?? fail('A table to write needs a color lookup table.');
  const points = clut.grid[0];
  if (clut.grid.some((g) => g !== points))
    fail('A 16-bit table has the same points along every input.');
  const inputs = clut.grid.length;
  const outputs = clut.outputs;
  const [inCurves, outCurves] =
    pipe.direction === 'AToB'
      ? [pipe.a ?? identityCurves(inputs), pipe.b ?? identityCurves(outputs)]
      : [pipe.m ?? identityCurves(inputs), pipe.a ?? identityCurves(outputs)];
  w.sig('mft2');
  w.u32(0);
  w.u8(inputs);
  w.u8(outputs);
  w.u8(points);
  w.u8(0);
  const matrix = pipe.direction === 'BToA' && pipe.matrix ? pipe.matrix : null;
  for (let i = 0; i < 9; i++) w.s15(matrix ? matrix[i] : i % 4 === 0 ? 1 : 0);
  const SIZE = 256;
  const ins = inCurves.map((c) => curveEntries(c, SIZE));
  const outs = outCurves.map((c) => curveEntries(c, SIZE));
  const inSize = Math.max(...ins.map((e) => e.length));
  const outSize = Math.max(...outs.map((e) => e.length));
  const resample = (e: number[], size: number) =>
    e.length === size
      ? e
      : Array.from({ length: size }, (_, i) => {
          const at = (i / (size - 1)) * (e.length - 1);
          const k = Math.min(e.length - 2, Math.floor(at));
          return Math.round(e[k] + (e[k + 1] - e[k]) * (at - k));
        });
  w.u16(inSize);
  w.u16(outSize);
  for (const e of ins) for (const v of resample(e, inSize)) w.u16(v);
  for (const v of wholeClut(clut)) w.u16(toU16(v));
  for (const e of outs) for (const v of resample(e, outSize)) w.u16(v);
}

function writeDesc(w: Writer, text: string) {
  const ascii = text.replace(/[^\x20-\x7e]/g, '?');
  w.sig('desc');
  w.u32(0);
  w.u32(ascii.length + 1);
  for (const c of ascii) w.u8(c.charCodeAt(0));
  w.u8(0);
  w.u32(0);
  w.u32(0);
  w.u16(0);
  w.u8(0);
  for (let i = 0; i < 67; i++) w.u8(0);
}

function writeText(w: Writer, text: string) {
  w.sig('text');
  w.u32(0);
  for (const c of text.replace(/[^\x20-\x7e]/g, '?')) w.u8(c.charCodeAt(0));
  w.u8(0);
}

function writeXyz(w: Writer, xyz: number[]) {
  w.sig('XYZ ');
  w.u32(0);
  for (const v of xyz) w.s15(v);
}

const SPACE_SIG: Record<ColorModel, string> = {
  rgb: 'RGB ',
  cmyk: 'CMYK',
  gray: 'GRAY',
  lab: 'Lab ',
};

/** The header's creation date (UTC year, month, day, hour, minute, second). */
const PROFILE_DATE = [2026, 1, 1, 0, 0, 0];

/** A spec as a version 2.4 ICC profile. */
export function writeIcc(spec: ProfileSpec): Uint8Array {
  const elements: [string, (w: Writer) => void][] = [
    ['desc', (w) => writeDesc(w, spec.name)],
    ['cprt', (w) => writeText(w, spec.copyright ?? 'No copyright')],
    ['wtpt', (w) => writeXyz(w, spec.white)],
  ];
  if (spec.black) elements.push(['bkpt', (w) => writeXyz(w, spec.black ?? [])]);
  const shaper = spec.shaper;
  if (shaper?.primaries) {
    const primaries = shaper.primaries;
    ['rXYZ', 'gXYZ', 'bXYZ'].forEach((sig, i) => {
      elements.push([sig, (w) => writeXyz(w, primaries[i])]);
    });
    ['rTRC', 'gTRC', 'bTRC'].forEach((sig, i) => {
      elements.push([sig, (w) => writeCurv(w, shaper.curves[i])]);
    });
  } else if (shaper) {
    elements.push(['kTRC', (w) => writeCurv(w, shaper.curves[0])]);
  }
  for (const [sig, pipe] of Object.entries(spec.tables)) {
    if (pipe) elements.push([sig, (w) => writeLut16(w, pipe)]);
  }
  // Tags first, then their elements, each 4-byte aligned.
  const body = new Writer();
  const table: { sig: string; at: number; size: number }[] = [];
  const start = 128 + 4 + elements.length * 12;
  for (const [sig, write] of elements) {
    const at = start + body.at;
    write(body);
    table.push({ sig, at, size: start + body.at - at });
    body.pad();
  }
  const w = new Writer();
  const size = start + body.at;
  w.u32(size);
  w.u32(0);
  w.u32(0x02400000);
  w.sig(spec.deviceClass);
  w.sig(SPACE_SIG[spec.model]);
  w.sig(spec.pcs === 'Lab' ? 'Lab ' : 'XYZ ');
  // A fixed date, not the clock: the same spec is the same bytes in every
  // file (and the same file exported twice is the same file).
  for (const v of PROFILE_DATE) w.u16(v);
  w.sig('acsp');
  // Platform, flags, manufacturer, model and attributes (two words).
  for (let i = 0; i < 6; i++) w.u32(0);
  w.u32(INTENT_OF.indexOf(spec.intent ?? 'perceptual'));
  for (const v of D50) w.s15(v);
  w.u32(0);
  while (w.at < 128) w.u8(0);
  w.u32(elements.length);
  for (const { sig, at, size: s } of table) {
    w.sig(sig);
    w.u32(at);
    w.u32(s);
  }
  return new Uint8Array([...w.bytes, ...body.bytes]);
}
