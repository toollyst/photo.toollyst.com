import { CHANNELS, type ColorProfile, colorProfile } from './icc';
import { iccOf, readIcc } from './icc-file';

/*
 * A printer's own profile (Photoshop's Proof Setup › Custom, a press's or
 * an inkjet paper's .icc) as the press a document is proofed and separated
 * for. What the document needs of it, its color tables, is kept as they
 * are, to the last bit, as an asset of the document (as a LUT's table is):
 * a table sampled again into a smaller grid put down up to a quarter more
 * or less ink than the printer's own. Pure, but for the profiles the
 * window or a worker has been given (`knowPress`).
 */

/** A press profile as a document keeps it: its name, what it prints with, and its tables' asset. */
export type PressProfile =
  | { name: string; model: 'cmyk' | 'rgb'; asset: string }
  /** From before its tables were an asset: a small profile, base64. */
  | { name: string; icc: string };

/** The media type of a press's tables kept as an asset. */
export const PRESS_FILE_TYPE = 'application/x-toollyst-press';

/** Whether an asset is a press's tables: its id says so (`pressAsset`). */
export const isPressAsset = (id: string) => id.startsWith('press-');

/** FNV-1a over bytes, from `seed`. */
function fnv(bytes: Uint8Array, seed: number) {
  let hash = seed;
  for (let i = 0; i < bytes.length; i++) {
    hash ^= bytes[i];
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

/** What converts a printer's colors, of the tags its profile has. */
const NEEDED: ReadonlySet<string> = new Set([
  ...['A2B0', 'A2B1', 'A2B2', 'B2A0', 'B2A1', 'B2A2', 'gamt'],
  ...['wtpt', 'bkpt', 'chad', 'desc', 'cprt'],
  ...['rXYZ', 'gXYZ', 'bXYZ', 'rTRC', 'gTRC', 'bTRC'],
]);

/**
 * A printer's profile file as a document keeps it: named by what it holds,
 * so the same one is the same asset wherever it comes from. Throws a
 * sentence people can read when the file is no such profile.
 */
export function pressAsset(file: Uint8Array): {
  press: Extract<PressProfile, { asset: string }>;
  blob: Blob;
} {
  const spec = readIcc(file);
  if (spec.model !== 'cmyk' && spec.model !== 'rgb') {
    throw new Error('A printer’s profile is RGB or CMYK.');
  }
  if (spec.deviceClass === 'abst') {
    throw new Error('An abstract profile is no printer’s.');
  }
  const bytes = iccOf(file, NEEDED);
  const asset = `press-${fnv(bytes, 0x811c9dc5)}${fnv(bytes, 0x01234567)}`;
  knowPress(asset, bytes);
  return {
    press: {
      name: spec.name.trim() || 'Printer profile',
      model: spec.model,
      asset,
    },
    blob: new Blob([bytes as Uint8Array<ArrayBuffer>], {
      type: PRESS_FILE_TYPE,
    }),
  };
}

type Known = { bytes: Uint8Array; profile: ColorProfile | null };

/** The presses' tables this window or worker has, by asset. */
const known = new Map<string, Known>();

const read = (bytes: Uint8Array): ColorProfile | null => {
  try {
    const spec = readIcc(bytes);
    return (spec.model === 'cmyk' || spec.model === 'rgb') &&
      CHANNELS[spec.model] > 0
      ? colorProfile(spec)
      : null;
  } catch {
    return null;
  }
};

/** Gives a press's tables, by the asset they are kept as. */
export function knowPress(asset: string, bytes: Uint8Array) {
  if (!known.has(asset)) known.set(asset, { bytes, profile: read(bytes) });
}

/** Whether what converts for this press is here: none is needed for our own. */
export const knowsPress = (press: PressProfile | undefined) =>
  !press || 'icc' in press || known.has(press.asset);

const older = new Map<string, Known>();

function keptOf(press: PressProfile): Known {
  if ('asset' in press) {
    const kept = known.get(press.asset);
    // Never another press's numbers in its place.
    if (!kept) throw new Error('The printer’s profile isn’t here yet.');
    return kept;
  }
  let kept = older.get(press.icc);
  if (!kept) {
    let bytes = new Uint8Array();
    try {
      bytes = Uint8Array.from(atob(press.icc), (c) => c.charCodeAt(0));
    } catch {
      // Read as no profile.
    }
    kept = { bytes, profile: read(bytes) };
    older.set(press.icc, kept);
  }
  return kept;
}

/** A kept press profile ready to convert; null when it doesn't read. Throws while its tables aren't here (`knowsPress`). */
export const keptPress = (press: PressProfile): ColorProfile | null =>
  keptOf(press).profile;

/** A kept press profile's bytes, to embed in a file separated for it. */
export const pressBytes = (press: PressProfile): Uint8Array =>
  keptOf(press).bytes;
