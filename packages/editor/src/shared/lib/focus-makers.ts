import { nikonPoints } from './focus-nikon';
import {
  type Directory,
  type Maker,
  type MakerNotes,
  makerOf,
  noteDirectory,
  number,
  numbers,
  within,
} from './maker-notes';
import { type Entry, textAt } from './tiff-read';

/*
 * Where each maker's cameras write what they focused on: in notes of their
 * own inside the EXIF, each in its own way (as ExifTool documents them).
 * Read in shares of the frame the camera focused in, as its sensor lies.
 * A camera that isn't known, a photo focused by hand and a value that only
 * stands for "nothing" say nothing. Pure.
 */

/** A place in shares of `frame`: its middle, and its size where it is said. */
export type FocusSpot = {
  x: number;
  y: number;
  width?: number;
  height?: number;
};

export type SpotsFound = {
  spots: FocusSpot[];
  /** The camera says it is sharp there; else only that it was to look there. */
  sure: boolean;
  /** The size the places are shares of; none: the photo's own. */
  frame?: { width: number; height: number };
  /** The frame is the camera's own file, pixel for pixel: a picture of another shape was cropped since. */
  whole?: boolean;
  /** The camera turned the picture itself, as this orientation says. */
  turned?: number;
};

const signed = (n: number) => (n > 0x7fff ? n - 0x10000 : n);

/** Canon's lists: where the camera could look, and which of those were sharp. */
function canon({ model }: MakerNotes, from: Directory): SpotsFound | null {
  // Its settings: focused by hand.
  const mode = numbers(from, 0x01, 8)[7];
  if (mode === 3 || mode === 6) return null;
  const newer = [0x26, 0x32, 0x3c]
    .map((tag) => numbers(from, tag))
    .find((list) => list.length > 12 && list[0] === list.length * 2);
  const list = newer ?? numbers(from, 0x12);
  // The newer has its length and how it looked before the rest, and a size for each place.
  const start = newer ? 2 : 0;
  const [count, valid, , , width, height] = list.slice(start);
  if (!count || !valid || !width || !height || valid > count) return null;
  let at = start + 6;
  const take = (many: number) => {
    const part = list.slice(at, at + many);
    at += many;
    return part;
  };
  const wide = newer ? take(count) : take(1);
  const high = newer ? take(count) : take(1);
  const across = take(count).map(signed);
  const down = take(count).map(signed);
  const words = Math.ceil(count / 16);
  const sharp = take(words);
  const picked = newer ? take(words) : [];
  if (across.length < count || down.length < count) return null;
  const within = (bits: number[]) =>
    Array.from({ length: valid }, (_, i) => i).filter(
      (i) => (bits[i >> 4] ?? 0) & (1 << (i & 15)),
    );
  const isEos = /EOS/i.test(model);
  const shot = numbers(from, 0x04, 28);
  const on = within(sharp);
  const chosen = on.length || !isEos ? on : within(picked);
  // Counted from the middle: up, but down in the compacts, some called EOS M.
  const up = isEos && shot[26] !== 250 ? -1 : 1;
  const spots = chosen.map((i) => ({
    x: 0.5 + across[i] / width,
    y: 0.5 + (up * down[i]) / height,
    width: (wide[i] ?? wide[0]) / width,
    height: (high[i] ?? high[0]) / height,
  }));
  // Some count in hundredths, or in units of their own.
  const isPixels = width >= 640 && height >= 480;
  const turned = [undefined, 6, 3, 8][shot[27]];
  return {
    spots,
    sure: on.length > 0,
    ...(isPixels ? { frame: { width, height } } : {}),
    ...(turned ? { turned } : {}),
  };
}

/** What Nikon writes where it focused on the sensor itself, by the version of its record. */
const NIKON_AREAS: readonly [version: RegExp, at: number][] = [
  [/^0100/, 0x10],
  [/^0101/, 0x46],
  [/^03/, 0x2a],
  [/^04/, 0x3e],
];

/** How many points it focuses by phase with, by the number it writes for that. */
const NIKON_POINTS: Record<number, number> = {
  1: 51,
  3: 39,
  7: 153,
  8: 81,
  9: 105,
};

/** The points it used, by their numbers: what focusing by phase writes. */
function nikonNumbers(
  model: string,
  version: string,
  view: DataView,
  { at, count: size }: Entry,
  crop: number[],
): SpotsFound | null {
  if (!/^0[13]/.test(version)) return null;
  const count = NIKON_POINTS[view.getUint8(at + 6)];
  const points = count ? nikonPoints(model, count) : null;
  // A bit for each, the first the lowest of the first byte.
  const bits = at + (version.startsWith('03') ? 10 : 8);
  if (!points || bits + Math.ceil(count / 8) > at + size) return null;
  const spots = points.filter(
    (_, i) => view.getUint8(bits + (i >> 3)) & (1 << (i & 7)),
  );
  if (!spots.length) return null;
  // The points lie over the whole sensor; the picture may be a part of it (DX).
  const [, fullWidth, fullHeight, width, height, left, top] = crop;
  if (!(width > 0 && height > 0 && fullWidth >= width && fullHeight >= height))
    return { spots, sure: true, frame: { width: 3, height: 2 } };
  const [across, down] = [fullWidth / width, fullHeight / height];
  return {
    spots: spots.map((spot) => ({
      x: spot.x * across - left / width,
      y: spot.y * down - top / height,
      width: spot.width * across,
      height: spot.height * down,
    })),
    sure: true,
    frame: { width, height },
  };
}

function nikon({ model }: MakerNotes, from: Directory): SpotsFound | null {
  const { tiff: own } = from;
  const { view } = own;
  const mode = from.entries.get(0x07);
  if (mode && /^(MF|MANUAL)/i.test(textAt(own, mode) ?? '')) return null;
  const record = from.entries.get(0xb7);
  if (!record || record.count < 0x1c) return null;
  const version = textAt(own, { ...record, type: 2, count: 4 }) ?? '';
  const area = NIKON_AREAS.find(([is]) => is.test(version))?.[1];
  const byNumber = nikonNumbers(
    model,
    version,
    view,
    record,
    numbers(from, 0x1b, 7),
  );
  if (byNumber) return byNumber;
  if (area === undefined || area + 12 > record.count) return null;
  if (!version.startsWith('04') && !view.getUint8(record.at + 4)) return null;
  const read = (little: boolean) =>
    [0, 2, 4, 6, 8, 10].map((n) =>
      view.getUint16(record.at + area + n, little),
    );
  const fits = ([width, height, x, y]: number[]) =>
    width >= 640 &&
    height >= 480 &&
    x > 0 &&
    y > 0 &&
    x < width &&
    y < height &&
    width / height < 3 &&
    height / width < 3;
  // Newer ones are little-endian whatever the notes round them are.
  const found = [read(own.little), read(!own.little)].find(fits);
  if (!found) return null;
  const [width, height, x, y, wide, high] = found;
  return {
    spots: [
      {
        x: x / width,
        y: y / height,
        width: wide / width,
        height: high / height,
      },
    ],
    sure: true,
    frame: { width, height },
  };
}

function sony({ model }: MakerNotes, from: Directory): SpotsFound | null {
  // By hand; most compacts write nothing there.
  const isSaidHow =
    !/^DSC-/.test(model) ||
    /^DSC-(RX10M4|RX100M[5-9]|HX9[59]|RX0M2)/.test(model);
  if (isSaidHow && number(from, 0x201b) === 0) return null;
  const [width, height, x, y] =
    [0x2027, 0x204a]
      .map((tag) => numbers(from, tag, 4))
      .find((four) => four[0] > 0 && four[1] > 0) ?? [];
  if (!width || !height || !x || !y) return null;
  const size = from.entries.get(0x2037);
  const [wide, high, isSaid] = size
    ? [0, 2, 4].map((n) =>
        from.tiff.view.getUint16(size.at + n, from.tiff.little),
      )
    : [];
  // Where it doesn't know it writes the middle, with no size.
  const isMiddle =
    Math.abs(x / width - 0.5) < 1e-3 && Math.abs(y / height - 0.5) < 1e-3;
  if (!isSaid && isMiddle) return null;
  return {
    spots: [
      {
        x: x / width,
        y: y / height,
        ...(isSaid ? { width: wide / width, height: high / height } : {}),
      },
    ],
    sure: true,
    frame: { width, height },
    whole: true,
  };
}

/** Fujifilm's is in the photo's own pixels, so its size is needed: `frame` is left to the caller. */
function fujifilm(_: MakerNotes, from: Directory): SpotsFound | null {
  if (number(from, 0x1021) === 1) return null;
  const [x, y] = numbers(from, 0x1023, 2);
  return x && y ? { spots: [{ x, y }], sure: true } : null;
}

function olympus(_: MakerNotes, from: Directory): SpotsFound | null {
  const set = within(from, 0x2020);
  if (!set) return null;
  // By hand.
  if (numbers(set, 0x301, 1)[0] === 10) return null;
  // The first of five says nothing.
  const [, left, top, right, bottom] = numbers(set, 0x305, 5);
  if (![left, top, right, bottom].every((n) => n >= 0 && n <= 1)) return null;
  if (!left && !top && !right && !bottom) return null;
  return {
    spots: [
      {
        x: (left + right) / 2,
        y: (top + bottom) / 2,
        ...(right > left && bottom > top
          ? { width: right - left, height: bottom - top }
          : {}),
      },
    ],
    sure: true,
  };
}

function panasonic(_: MakerNotes, from: Directory): SpotsFound | null {
  if (number(from, 0x07) === 2) return null;
  const [x, y] = numbers(from, 0x4d, 2);
  if (!(x > 0 && x < 1 && y > 0 && y < 1)) return null;
  const [width, height] = numbers(from, 0xde, 2);
  return {
    spots: [
      {
        x,
        y,
        ...(width > 0 && width < 1 && height > 0 && height < 1
          ? { width, height }
          : {}),
      },
    ],
    sure: true,
  };
}

const READ: Partial<
  Record<Maker, (notes: MakerNotes, from: Directory) => SpotsFound | null>
> = { canon, nikon, sony, fujifilm, olympus, panasonic };

/** What a maker's notes say was focused on; null when they don't, or no one here knows how they say it. */
export function spotsIn(notes: MakerNotes): SpotsFound | null {
  const maker = makerOf(notes.make);
  const read = maker && READ[maker];
  const from = read && noteDirectory(notes);
  return from ? read(notes, from) : null;
}
