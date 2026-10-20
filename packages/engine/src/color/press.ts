import {
  CHANNELS,
  type ColorProfile,
  codedOfPcs,
  colorProfile,
  type Intent,
  type Pipe,
  type ProfileSpec,
  pcsOfCoded,
  type TableTag,
} from './icc';
import { readIcc, writeIcc } from './icc-file';

/*
 * A printer's own profile (Photoshop's Proof Setup › Custom, a press's or
 * an inkjet paper's .icc) as the press a document is proofed and
 * separated for. The person's file is not kept: it is read once and
 * sampled into a small profile of our own (16-bit tables, Lab PCS, each
 * intent it converts with), as a .cube becomes a LUT's table; that is
 * what the document keeps. Pure.
 */

/** Points along each device axis of the to-PCS tables (four inks make a 4D table), and of the from-PCS ones. */
const TO_PCS_GRID = { cmyk: 9, rgb: 17 } as const;
const FROM_PCS_GRID = 17;

const identity = (n: number) =>
  Array.from({ length: n }, () => ({ kind: 'gamma' as const, gamma: 1 }));

/** Every point of a grid of `n` points along `channels` axes, first axis slowest, as 0–1. */
function* gridPoints(n: number, channels: number) {
  const point = new Array<number>(channels).fill(0);
  const total = n ** channels;
  for (let i = 0; i < total; i++) {
    let rest = i;
    for (let c = channels - 1; c >= 0; c--) {
      point[c] = (rest % n) / (n - 1);
      rest = Math.floor(rest / n);
    }
    yield point;
  }
}

function toPcsTable(profile: ColorProfile, intent: Intent, n: number): Pipe {
  const channels = profile.channels;
  const convert = profile.toPcs(intent);
  const data = new Float32Array(n ** channels * 3);
  let at = 0;
  for (const point of gridPoints(n, channels)) {
    for (const v of codedOfPcs('Lab', 'legacy', convert(point))) data[at++] = v;
  }
  return {
    direction: 'AToB',
    a: identity(channels),
    clut: { grid: new Array(channels).fill(n), outputs: 3, data },
    b: identity(3),
    pcsCoding: 'legacy',
  };
}

function fromPcsTable(profile: ColorProfile, intent: Intent): Pipe {
  const channels = profile.channels;
  const convert = profile.fromPcs(intent);
  const n = FROM_PCS_GRID;
  const data = new Float32Array(n ** 3 * channels);
  let at = 0;
  for (const lab of gridPoints(n, 3)) {
    const device = convert(pcsOfCoded('Lab', 'legacy', lab));
    for (let c = 0; c < channels; c++) data[at++] = device[c] ?? 0;
  }
  return {
    direction: 'BToA',
    m: identity(3),
    clut: { grid: [n, n, n], outputs: channels, data },
    a: identity(channels),
    pcsCoding: 'legacy',
  };
}

const sameTable = (a: Pipe | undefined, b: Pipe | undefined) => {
  const x = a?.clut?.data;
  const y = b?.clut?.data;
  if (!x || !y || x.length !== y.length) return false;
  for (let i = 0; i < x.length; i++) {
    if (Math.abs(x[i] - y[i]) > 1e-4) return false;
  }
  return true;
};

/**
 * A printer's profile (RGB or CMYK, an output, screen or input profile's
 * device colors) sampled into a small profile of our own that converts
 * the same way: device to Lab (perceptual and colorimetric), Lab to
 * device by each intent (a table the same as the perceptual one is left
 * out, as the profile falls back to it). Throws a sentence people can
 * read when the file is no such profile.
 */
export function compactPress(bytes: Uint8Array): ProfileSpec {
  const spec = readIcc(bytes);
  if (spec.model !== 'cmyk' && spec.model !== 'rgb') {
    throw new Error('A printer’s profile is RGB or CMYK.');
  }
  if (spec.deviceClass === 'abst') {
    throw new Error('An abstract profile is no printer’s.');
  }
  const profile = colorProfile(spec);
  const n = TO_PCS_GRID[spec.model];
  const tables: Partial<Record<TableTag, Pipe>> = {
    A2B0: toPcsTable(profile, 'perceptual', n),
    A2B1: toPcsTable(profile, 'relative', n),
    B2A0: fromPcsTable(profile, 'perceptual'),
  };
  if (sameTable(tables.A2B0, tables.A2B1)) delete tables.A2B1;
  for (const [tag, intent] of [
    ['B2A1', 'relative'],
    ['B2A2', 'saturation'],
  ] as const) {
    const table = fromPcsTable(profile, intent);
    if (!sameTable(table, tables.B2A0)) tables[tag] = table;
  }
  return {
    name: spec.name.trim() || 'Printer profile',
    ...(spec.copyright ? { copyright: spec.copyright } : {}),
    deviceClass: 'prtr',
    model: spec.model,
    pcs: 'Lab',
    white: [...spec.white],
    ...(spec.black ? { black: [...spec.black] } : {}),
    tables,
    ...(spec.intent ? { intent: spec.intent } : {}),
  };
}

/** A press profile as a document keeps it: its name and our small profile's bytes, base64. */
export type PressProfile = { name: string; icc: string };

const toBase64 = (bytes: Uint8Array) => {
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(text);
};

/** A printer's profile file as a document keeps it. Throws as `compactPress` does. */
export function pressProfileOf(bytes: Uint8Array): PressProfile {
  const spec = compactPress(bytes);
  return { name: spec.name, icc: toBase64(writeIcc(spec)) };
}

const read = new Map<string, ColorProfile | null>();

/** A kept press profile ready to convert, read once; null when it doesn't read. */
export function keptPress(press: PressProfile): ColorProfile | null {
  let profile = read.get(press.icc);
  if (profile === undefined) {
    try {
      const bytes = Uint8Array.from(atob(press.icc), (c) => c.charCodeAt(0));
      const spec = readIcc(bytes);
      profile =
        (spec.model === 'cmyk' || spec.model === 'rgb') &&
        CHANNELS[spec.model] > 0
          ? colorProfile(spec)
          : null;
    } catch {
      profile = null;
    }
    read.set(press.icc, profile);
  }
  return profile;
}
