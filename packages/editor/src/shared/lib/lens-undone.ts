import { LENS_DOINGS, type LensDoing } from '@photo/engine';

import { fileXmp } from './file-metadata';
import {
  type Directory,
  type Maker,
  makerOf,
  noteDirectory,
  notesOf,
  number,
  within,
} from './maker-notes';
import { numberAt } from './tiff-read';

/*
 * What of a lens was undone already in the picture a file holds: by the
 * camera as it made its JPEG, which most now do and say in their own notes
 * (as ExifTool documents them), or by Lightroom before it was exported. So
 * a lens profile never straightens what is straight. A raw file is as the
 * lens drew it whatever it says: not asked about here. Pure.
 */

/** Which of a lens's doings a picture is free of already. */
type LensUndone = Record<LensDoing, boolean>;

const ALL: LensUndone = { distortion: true, fringes: true, vignetting: true };

type Camera = { from: Directory; model: string };

/** Sony's three settings: 2 is on, and a compact that has none of them always does it. */
function sony({ from }: Camera): LensUndone | null {
  const [shade, color, bend] = [0x2011, 0x2012, 0x2013].map((tag) =>
    number(from, tag),
  );
  if (bend === undefined) return null;
  const is = (setting: number) => setting === 2 || setting === 0xffffffff;
  return { distortion: is(bend), fringes: is(color), vignetting: is(shade) };
}

/** Canon's list of what it corrected: numbers of two bytes after its size. */
function canon({ from }: Camera): LensUndone | null {
  const list = from.entries.get(0x4015);
  const { view, little } = from.tiff;
  if (!list || list.count < 12 || view.getUint8(list.at) !== 0) return null;
  if (!view.getUint32(list.at)) return null;
  const at = (index: number) => view.getInt16(list.at + index * 2, little);
  return {
    vignetting: at(2) === 1,
    distortion: at(3) === 1,
    fringes: at(4) === 1 || at(5) === 1,
  };
}

/** Nikon's automatic distortion control, and how much it lightens the corners. Its colors are lined up in every JPEG of a camera that has it. */
function nikon({ from }: Camera): LensUndone | null {
  const list = from.entries.get(0x2b);
  if (!list || list.count < 5) return null;
  const on = from.tiff.view.getUint8(list.at + 4);
  return {
    distortion: on === 1 || on === 2,
    fringes: true,
    vignetting: (number(from, 0x2a) ?? 0) > 0,
  };
}

/** Olympus' without mirrors: a Micro Four Thirds camera straightens every picture, as its lenses are made for; its setting is for older lenses. */
const OLYMPUS_ALWAYS = /^(E-M|E-P|PEN|OM-|AIR)/;
/** Panasonic's that do: without mirrors, and the larger of its compacts. */
const PANASONIC_ALWAYS = /^(D(MC|C)-(G|FZ\d{3}|LX([3-9]|1\d))|DC-S\d)/;

function olympus({ from, model }: Camera): LensUndone | null {
  const set = within(from, 0x2020);
  const made = within(from, 0x2040);
  const bend = (made && number(made, 0x1011)) ?? (set && number(set, 0x50b));
  const shade = (made && number(made, 0x1012)) ?? (set && number(set, 0x50c));
  if (OLYMPUS_ALWAYS.test(model)) return { ...ALL, vignetting: shade === 1 };
  return bend === undefined || bend === null
    ? null
    : { distortion: bend === 1, fringes: false, vignetting: shade === 1 };
}

const panasonic = ({ from, model }: Camera): LensUndone | null =>
  PANASONIC_ALWAYS.test(model)
    ? { ...ALL, vignetting: number(from, 0x8a) === 1 }
    : null;

function pentax({ from }: Camera): LensUndone | null {
  const list = from.entries.get(0x7d);
  if (!list || list.count < 3) return null;
  const at = (index: number) => from.tiff.view.getUint8(list.at + index) !== 0;
  return { distortion: at(0), fringes: at(1), vignetting: at(2) };
}

const SAYS: Partial<Record<Maker, (camera: Camera) => LensUndone | null>> = {
  sony,
  canon,
  nikon,
  olympus,
  panasonic,
  pentax,
};

/** Cameras that always do it and never say so: Fujifilm's of one system, Leica's without mirrors, phones. */
const ALWAYS: readonly [make: RegExp, model: RegExp][] = [
  [/^fujifilm/i, /^(X|GFX)/i],
  [/^leica/i, /^LEICA (Q|SL|CL|TL?\b)/i],
  [
    /^(apple|google|samsung|xiaomi|huawei|honor|oneplus|oppo|vivo|motorola|lge?\b|nothing)/i,
    /^(?!.*\bNX)/,
  ],
];

const isTold = (xmp: string, name: string, value: string) =>
  new RegExp(`crs:${name}\\s*(=\\s*["']|>)\\s*${value}\\b`, 'i').test(xmp);

/** What Lightroom undid before it made this picture; null when it made it with none of that, or didn't make it. */
function byLightroom(xmp: string): LensUndone | null {
  if (!isTold(xmp, 'AlreadyApplied', 'True')) return null;
  const isOn = isTold(xmp, 'LensProfileEnable', '1');
  const fringes = isOn || isTold(xmp, 'AutoLateralCA', '1');
  return fringes ? { distortion: isOn, fringes, vignetting: isOn } : null;
}

/** How far a photo is turned from how its sensor lay, by EXIF's orientation: degrees clockwise. */
const TURNS: Record<number, 90 | 180 | 270> = { 3: 180, 6: 90, 8: 270 };

/** What a file says of its lens beside its name. */
export type LensSaid = {
  /** What of its doings is undone already; null when it can't be told. */
  done: LensDoing[] | null;
  turn: 0 | 90 | 180 | 270;
};

const listed = (undone: LensUndone | null) =>
  undone && LENS_DOINGS.filter((doing) => undone[doing]);

/** What a file's bytes say was undone of its lens, and which way the camera lay. */
export function readLensSaid(bytes: Uint8Array): LensSaid {
  const written = notesOf(bytes);
  const orientation = written?.main.get(0x0112);
  const turn =
    (written &&
      orientation &&
      TURNS[numberAt(written.tiff, orientation) ?? 1]) ||
    0;
  const xmp = fileXmp(bytes);
  const edited = xmp ? byLightroom(xmp) : null;
  if (edited || !written) return { done: listed(edited), turn };
  const { make, model, notes } = written;
  const maker = makerOf(make);
  const from = notes && noteDirectory(notes);
  const said =
    maker && notes && from ? (SAYS[maker]?.({ from, model }) ?? null) : null;
  const isAlways = ALWAYS.some(([is, has]) => is.test(make) && has.test(model));
  return { done: listed(said ?? (isAlways ? ALL : null)), turn };
}

/** Where a camera writes it: near the start of its file. */
const READ_BYTES = 4 * 1024 * 1024;

const known = new WeakMap<Blob, Promise<LensSaid>>();

/** `readLensSaid` of a file, read once; nothing when it can't be read. */
export function fileLensSaid(file: Blob): Promise<LensSaid> {
  let read = known.get(file);
  if (!read) {
    read = file
      .slice(0, READ_BYTES)
      .arrayBuffer()
      .then((bytes) => readLensSaid(new Uint8Array(bytes)))
      .catch((): LensSaid => ({ done: null, turn: 0 }));
    known.set(file, read);
  }
  return read;
}
