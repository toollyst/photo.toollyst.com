import type { FileFocus, FocusPlace } from '@photo/doc';
import type { Size } from '@photo/engine';

import { type SpotsFound, spotsIn } from './focus-makers';
import { notesOf } from './maker-notes';
import { type Entry, numberAt, type Tiff } from './tiff-read';

/*
 * Where a photo's file says the camera focused, the photo upright: from its
 * maker's own notes (`focus-makers.ts`), else the standard's subject area,
 * which phones write.
 */

type Directory = ReadonlyMap<number, Entry>;

/** An area over more of the photo than this is the whole scene, not a place in it. */
const MOST = 0.2;

/** Where a share of the picture as its sensor lies is once it is upright, by EXIF's orientation. */
const UPRIGHT: Record<number, (x: number, y: number) => [number, number]> = {
  2: (x, y) => [1 - x, y],
  3: (x, y) => [1 - x, 1 - y],
  4: (x, y) => [x, 1 - y],
  5: (x, y) => [y, x],
  6: (x, y) => [1 - y, x],
  7: (x, y) => [1 - y, 1 - x],
  8: (x, y) => [y, 1 - x],
};

const upright = (place: FocusPlace, orientation: number): FocusPlace => {
  const [x, y] = UPRIGHT[orientation]?.(place.x, place.y) ?? [place.x, place.y];
  const { width, height } = place;
  if (width === undefined) return { x, y };
  return orientation > 4
    ? { x, y, width: height, height: width }
    : { x, y, width, height };
};

/** The shapes cameras make pictures in: any other was cropped since. */
const SHAPES = [1, 5 / 4, 4 / 3, 3 / 2, 16 / 9, 65 / 24];

/**
 * Shares of the frame the camera focused in as shares of the picture it
 * made: one of another shape is the middle of the frame. Null when a program
 * cropped or turned the picture since.
 */
function inPicture(
  spot: FocusPlace,
  { frame, whole }: SpotsFound,
  picture: Size | undefined,
): FocusPlace | null {
  if (!frame || !picture) return spot;
  const [was, is] = [
    frame.width / frame.height,
    picture.width / picture.height,
  ];
  if (Math.abs(was / is - 1) < 0.02) return spot;
  if (whole || is < 0.98) return null;
  if (!SHAPES.some((shape) => Math.abs(is / shape - 1) < 0.01)) return null;
  const [across, down] = is > was ? [1, is / was] : [was / is, 1];
  const { width, height } = spot;
  return {
    x: 0.5 + (spot.x - 0.5) * across,
    y: 0.5 + (spot.y - 0.5) * down,
    ...(width === undefined || height === undefined
      ? {}
      : { width: width * across, height: height * down }),
  };
}

const number = (tiff: Tiff, from: Directory, tag: number, index = 0) => {
  const entry = from.get(tag);
  return entry && index < entry.count
    ? numberAt(tiff, entry, index)
    : undefined;
};

/** The standard's subject area, in the photo's pixels: a point, a circle or a box. */
function subject(tiff: Tiff, exif: Directory, picture?: Size) {
  const entry = exif.get(0x9214);
  if (!entry || !picture || entry.count < 2 || entry.count > 4) return null;
  const [x, y, wide = 0, high = wide] = Array.from(
    { length: entry.count },
    (_, i) => numberAt(tiff, entry, i) ?? 0,
  );
  if (wide * high > MOST * picture.width * picture.height) return null;
  const { width, height } = picture;
  return {
    spots: [
      {
        x: x / width,
        y: y / height,
        ...(wide && high ? { width: wide / width, height: high / height } : {}),
      },
    ],
    sure: true,
  };
}

/** How large a JPEG's picture is, as it is stored; null for another file. */
function jpegSize(bytes: Uint8Array): Size | null {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  for (let at = 2; at + 9 <= bytes.length && bytes[at] === 0xff; ) {
    const marker = bytes[at + 1];
    const isFrame =
      marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);
    if (isFrame) {
      return {
        width: (bytes[at + 7] << 8) | bytes[at + 8],
        height: (bytes[at + 5] << 8) | bytes[at + 6],
      };
    }
    at += 2 + ((bytes[at + 2] << 8) | bytes[at + 3]);
  }
  return null;
}

/** Where a file's bytes say the camera focused; null when they don't. */
export function readFocus(bytes: Uint8Array): FileFocus | null {
  const written = notesOf(bytes);
  if (!written) return null;
  const { tiff, main, said, exif, notes } = written;
  const width = number(said, exif, 0xa002);
  const height = number(said, exif, 0xa003);
  const picture = width && height ? { width, height } : undefined;
  // Cropped by a program that left what the camera said.
  const stored = jpegSize(bytes);
  if (
    stored &&
    picture &&
    Math.abs(
      (stored.width * picture.height) / (stored.height * picture.width) - 1,
    ) > 0.02
  ) {
    return null;
  }
  let found = notes && spotsIn(notes);
  if (found?.frame === undefined && found?.spots.some(({ x }) => x > 1)) {
    // In the picture's own pixels.
    found = picture
      ? {
          sure: found.sure,
          spots: found.spots.map(({ x, y }) => ({
            x: x / picture.width,
            y: y / picture.height,
          })),
        }
      : null;
  }
  found ??= subject(said, exif, picture);
  if (!found) return null;
  const stated = number(tiff, main, 0x0112) ?? 1;
  // Some compacts turn the picture and say it only in their notes.
  const isTurned =
    stated === 1 &&
    !!found.turned &&
    !!picture &&
    picture.width < picture.height;
  const orientation = isTurned ? (found.turned ?? 1) : stated;
  const lying =
    isTurned && picture
      ? { width: picture.height, height: picture.width }
      : picture;
  const from = found;
  const places = found.spots.flatMap((spot) => {
    const place = inPicture(spot, from, lying);
    return place && place.x >= 0 && place.x <= 1 && place.y >= 0 && place.y <= 1
      ? upright(place, orientation)
      : [];
  });
  if (!places.length) return null;
  return {
    places,
    sure: found.sure,
    ...(lying
      ? {
          size:
            orientation > 4
              ? { width: lying.height, height: lying.width }
              : lying,
        }
      : {}),
  };
}

/** Where a camera writes it: near the start of its file. */
const READ_BYTES = 4 * 1024 * 1024;

const known = new WeakMap<Blob, Promise<FileFocus | null>>();

/** Where a file says the camera focused, read once; null when it doesn't, or can't be read. */
export function fileFocus(file: Blob): Promise<FileFocus | null> {
  let read = known.get(file);
  if (!read) {
    read = file
      .slice(0, READ_BYTES)
      .arrayBuffer()
      .then((bytes) => readFocus(new Uint8Array(bytes)))
      .catch(() => null);
    known.set(file, read);
  }
  return read;
}
