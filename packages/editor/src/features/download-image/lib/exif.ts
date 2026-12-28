import type { ExportedShot } from '@photo/doc';

/*
 * How and where a photo was taken as EXIF, and TIFF's directories, which
 * EXIF is made of: what cameras write and every viewer reads. Only what is
 * given: a camera's serial number, its owner or its own notes never are.
 */

/** Text as EXIF has it, in ASCII; null for what can't be said so (the XMP has it, in its own letters). */
function ascii(text: string): Uint8Array | null {
  const plain = text
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/©/g, '(c)');
  return /^[\x20-\x7e]+$/.test(plain)
    ? Uint8Array.from(`${plain}\0`, (char) => char.charCodeAt(0))
    : null;
}

/** How a TIFF says its numbers: the byte order, and whether it is a BigTIFF. */
export type TiffForm = { little: boolean; big: boolean };

const BYTE = 1;
const ASCII = 2;
const SHORT = 3;
const LONG = 4;
const RATIONAL = 5;
const UNDEFINED = 7;

/** An entry of a directory: its bytes as they are in the file, or another directory it points at. */
export type TiffEntry = {
  tag: number;
  type: number;
  count: number;
  value: Uint8Array | TiffEntry[];
};

/** The number in the bytes a form has it in. */
function numberIn({ little }: TiffForm, size: 2 | 4 | 8, value: number) {
  const bytes = new Uint8Array(size);
  const view = new DataView(bytes.buffer);
  if (size === 2) view.setUint16(0, value, little);
  else if (size === 4) view.setUint32(0, value, little);
  else view.setBigUint64(0, BigInt(value), little);
  return bytes;
}

const joined = (parts: readonly Uint8Array[]) => {
  const out = new Uint8Array(
    parts.reduce((sum, { length }) => sum + length, 0),
  );
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
};

const even = (bytes: Uint8Array) =>
  bytes.length % 2 ? joined([bytes, new Uint8Array(1)]) : bytes;

/**
 * A directory for a file's byte `at`: itself, then what its entries hold
 * that doesn't fit in them, those it points at among it.
 */
export function directoryAt(
  at: number,
  entries: readonly TiffEntry[],
  form: TiffForm,
): Uint8Array<ArrayBuffer> {
  const word = form.big ? 8 : 4;
  const sorted = [...entries].sort((a, b) => a.tag - b.tag);
  const size = (form.big ? 8 : 2) + sorted.length * (4 + word * 2) + word;
  const after: Uint8Array[] = [];
  let next = at + size;
  const keep = (bytes: Uint8Array) => {
    const place = next;
    const whole = even(bytes);
    after.push(whole);
    next += whole.length;
    return numberIn(form, word, place);
  };
  const rows = sorted.map(({ tag, type, count, value }) => {
    let held: Uint8Array;
    if (Array.isArray(value)) held = keep(directoryAt(next, value, form));
    else if (value.length > word) held = keep(value);
    else held = joined([value, new Uint8Array(word - value.length)]);
    return joined([
      numberIn(form, 2, tag),
      numberIn(form, 2, type),
      numberIn(form, word, count),
      held,
    ]);
  });
  return joined([
    numberIn(form, form.big ? 8 : 2, sorted.length),
    ...rows,
    // No directory after it.
    new Uint8Array(word),
    ...after,
  ]);
}

/** A number as a fraction EXIF can hold: 1/250, 28/10. */
function fraction(value: number): [number, number] {
  if (value > 0 && value < 1) {
    const under = 1 / value;
    if (Math.abs(under - Math.round(under)) < under * 0.005) {
      return [1, Math.round(under)];
    }
  }
  return [Math.round(value * 10_000), 10_000];
}

/** Degrees as EXIF's degrees, minutes and seconds. */
function sexagesimal(degrees: number): [number, number][] {
  const all = Math.round(Math.abs(degrees) * 3600 * 10_000);
  const minute = 60 * 10_000;
  return [
    [Math.floor(all / (60 * minute)), 1],
    [Math.floor(all / minute) % 60, 1],
    [all % minute, 10_000],
  ];
}

/** "2026-09-29T18:35:12" as a camera writes it. */
const exifDate = (taken: string) =>
  taken.replace('T', ' ').replace(/-/g, ':').slice(0, 19);

/** How and where it was taken, and who made it, as a TIFF's main directory has them. */
export function shotEntries(
  shot: ExportedShot,
  form: TiffForm,
  {
    creator,
    copyright,
  }: { creator?: string | null; copyright?: string | null },
): TiffEntry[] {
  const text = (tag: number, value: string | null | undefined) => {
    const bytes = value ? ascii(value) : null;
    return bytes
      ? [{ tag, type: ASCII, count: bytes.length, value: bytes }]
      : [];
  };
  const rational = (tag: number, ...values: [number, number][]) => [
    {
      tag,
      type: RATIONAL,
      count: values.length,
      value: joined(values.flat().map((each) => numberIn(form, 4, each))),
    },
  ];
  const short = (tag: number, value: number | undefined) =>
    value
      ? [
          {
            tag,
            type: SHORT,
            count: 1,
            value: numberIn(form, 2, Math.min(65_535, Math.round(value))),
          },
        ]
      : [];
  const { taken, place } = shot;
  const taking: TiffEntry[] = [
    ...(shot.shutter ? rational(0x829a, fraction(shot.shutter)) : []),
    ...(shot.aperture ? rational(0x829d, fraction(shot.aperture)) : []),
    ...short(0x8827, shot.iso),
    ...(taken ? text(0x9003, exifDate(taken)) : []),
    ...(shot.focalLength ? rational(0x920a, fraction(shot.focalLength)) : []),
    ...short(0xa405, shot.focal35),
    ...text(0xa434, shot.lens),
  ];
  const inside = (tag: number, value: TiffEntry[]) =>
    value.length ? [{ tag, type: LONG, count: 1, value }] : [];
  return [
    ...text(0x0110, shot.camera),
    ...text(0x013b, creator),
    ...text(0x8298, copyright),
    ...inside(
      0x8769,
      taking.length
        ? [
            ...taking,
            {
              tag: 0x9000,
              type: UNDEFINED,
              count: 4,
              value: Uint8Array.from('0232', (each) => each.charCodeAt(0)),
            },
          ]
        : [],
    ),
    ...inside(
      0x8825,
      place
        ? [
            {
              tag: 0,
              type: BYTE,
              count: 4,
              value: Uint8Array.of(2, 3, 0, 0),
            },
            ...text(1, place.latitude < 0 ? 'S' : 'N'),
            ...rational(2, ...sexagesimal(place.latitude)),
            ...text(3, place.longitude < 0 ? 'W' : 'E'),
            ...rational(4, ...sexagesimal(place.longitude)),
          ]
        : [],
    ),
  ];
}

/** The same as a file's own EXIF: a TIFF with nothing but it. Null when there is nothing to say. */
export function exifOf(
  shot: ExportedShot,
  by: Parameters<typeof shotEntries>[2],
): Uint8Array<ArrayBuffer> | null {
  const form = { little: true, big: false };
  const entries = shotEntries(shot, form, by);
  if (!entries.length) return null;
  return joined([
    Uint8Array.of(0x49, 0x49, 42, 0, 8, 0, 0, 0),
    directoryAt(8, entries, form),
  ]);
}
