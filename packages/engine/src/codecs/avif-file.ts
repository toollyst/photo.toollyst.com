/*
 * What a finished AVIF says besides its picture, put in its boxes
 * (ISO/IEC 14496-12, ISO/IEC 23008-12): the space its numbers are in, how
 * it was taken (EXIF) and what was said about it (XMP). The picture's own
 * data isn't touched, only moved along; what is said goes at the file's
 * end. Pure, for a file one encoder made (libavif's): a `meta` box after
 * `ftyp`, places from the file's start.
 */

/** What goes in: the ICC profile of its numbers (sRGB when null), a TIFF of EXIF, an XMP packet. */
export type AvifSaid = {
  icc?: Uint8Array | null;
  exif?: Uint8Array | null;
  xmp?: Uint8Array | null;
};

type Bytes = Uint8Array<ArrayBuffer>;

const u16 = (value: number) => [(value >> 8) & 0xff, value & 0xff];
const u32 = (value: number) => [
  (value >>> 24) & 0xff,
  (value >>> 16) & 0xff,
  ...u16(value),
];
const ascii = (text: string) =>
  Uint8Array.from(text, (char) => char.charCodeAt(0));

/** All of `parts`' bytes one after another. */
function joinBytes(...parts: (Uint8Array | readonly number[])[]): Bytes {
  const out = new Uint8Array(
    parts.reduce((sum, { length }) => sum + length, 0),
  );
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

const box = (type: string, ...parts: (Uint8Array | readonly number[])[]) => {
  const body = joinBytes(...parts);
  return joinBytes(u32(body.length + 8), ascii(type), body);
};

const typeAt = (bytes: Uint8Array, at: number) =>
  String.fromCharCode(...bytes.subarray(at + 4, at + 8));

type Box = { type: string; body: Uint8Array };

function boxesOf(bytes: Uint8Array): Box[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const boxes: Box[] = [];
  let at = 0;
  while (at + 8 <= bytes.length) {
    const size = view.getUint32(at);
    if (size < 8 || at + size > bytes.length) {
      throw new Error('This AVIF’s boxes can’t be read.');
    }
    boxes.push({
      type: typeAt(bytes, at),
      body: bytes.subarray(at + 8, at + size),
    });
    at += size;
  }
  return boxes;
}

/** How far into the file its boxes go before the picture's data: what `avifSaying` needs of it; 0 when it is no AVIF of this kind. */
export function avifHeadLength(start: Uint8Array): number {
  if (start.length < 16 || typeAt(start, 0) !== 'ftyp') return 0;
  const view = new DataView(start.buffer, start.byteOffset, start.byteLength);
  const ftyp = view.getUint32(0);
  if (start.length < ftyp + 8 || typeAt(start, ftyp) !== 'meta') return 0;
  return ftyp + view.getUint32(ftyp);
}

/** Its picture's own colour box says sRGB; one of another space takes its profile beside it. */
function withColour(iprp: Uint8Array, primary: number, icc: Uint8Array | null) {
  const inside = boxesOf(iprp);
  const ipco = inside.find(({ type }) => type === 'ipco');
  const ipma = inside.find(({ type }) => type === 'ipma');
  if (!ipco || !ipma) throw new Error('This AVIF’s boxes can’t be read.');
  const properties = boxesOf(ipco.body).map(({ type, body }) => {
    if (
      type !== 'colr' ||
      String.fromCharCode(...body.subarray(0, 4)) !== 'nclx'
    ) {
      return box(type, body);
    }
    // BT.709's primaries and sRGB's curve; its matrix and range as they are.
    return box(type, body.subarray(0, 4), u16(1), u16(13), body.subarray(8));
  });
  if (!icc) {
    return box('iprp', box('ipco', ...properties), box('ipma', ipma.body));
  }
  properties.push(box('colr', ascii('prof'), icc));
  // The new property among the main picture's: version 0, a byte each.
  const old = ipma.body;
  if (old[0] !== 0 || old[3] & 1) {
    throw new Error('This AVIF’s boxes can’t be read.');
  }
  const parts: (Uint8Array | number[])[] = [old.subarray(0, 8)];
  let at = 8;
  while (at + 3 <= old.length) {
    const end = at + 3 + old[at + 2];
    const mine = ((old[at] << 8) | old[at + 1]) === primary;
    parts.push(
      old.subarray(at, at + 2),
      [old[at + 2] + (mine ? 1 : 0)],
      old.subarray(at + 3, end),
      mine ? [properties.length] : [],
    );
    at = end;
  }
  return box('iprp', box('ipco', ...properties), box('ipma', ...parts));
}

/**
 * The file's new start (its `ftyp` and `meta`, in place of its first
 * `head.length` bytes) and what goes after its last byte, to say `said`.
 * `size` is the whole file's. Colour is left alone when `icc` isn't given.
 */
export function avifSaying(
  head: Uint8Array,
  size: number,
  { icc, exif, xmp }: AvifSaid,
): { head: Bytes; tail: Bytes } {
  const [ftyp, meta] = boxesOf(head);
  const inside = boxesOf(meta.body.subarray(4));
  const of = (type: string) => inside.find((each) => each.type === type)?.body;
  const pitm = of('pitm');
  const iloc = of('iloc');
  const iinf = of('iinf');
  if (!pitm || !iloc || !iinf || pitm[0] || iloc[0] || iinf[0]) {
    throw new Error('This AVIF’s boxes can’t be read.');
  }
  // Places and lengths of four bytes, no base: what libavif writes.
  if (iloc[4] !== 0x44 || iloc[5] >> 4) {
    throw new Error('This AVIF’s boxes can’t be read.');
  }
  const primary = (pitm[4] << 8) | pitm[5];
  const read = new DataView(iloc.buffer, iloc.byteOffset, iloc.byteLength);
  const places: { id: number; extents: [number, number][] }[] = [];
  let at = 8;
  for (let k = read.getUint16(6); k > 0; k--) {
    const id = read.getUint16(at);
    const count = read.getUint16(at + 4);
    at += 6;
    const extents: [number, number][] = [];
    for (let e = 0; e < count; e++, at += 8) {
      extents.push([read.getUint32(at), read.getUint32(at + 4)]);
    }
    places.push({ id, extents });
  }
  let next = Math.max(...places.map(({ id }) => id)) + 1;
  const items = [
    // The EXIF item says first how far in its TIFF starts.
    ...(exif
      ? [
          {
            id: next++,
            data: joinBytes(u32(0), exif),
            entry: joinBytes(ascii('Exif'), [0]),
          },
        ]
      : []),
    ...(xmp
      ? [
          {
            id: next++,
            data: joinBytes(xmp),
            entry: joinBytes(
              ascii('mime'),
              [0],
              ascii('application/rdf+xml\0'),
            ),
          },
        ]
      : []),
  ];
  const entries = boxesOf(iinf.subarray(6));
  const build = (moved: number) => {
    let start = size + moved + 8;
    const added = items.map(({ id, data }) => {
      const place = { id, extents: [[start, data.length] as [number, number]] };
      start += data.length;
      return place;
    });
    const all = [
      ...places.map(({ id, extents }) => ({
        id,
        extents: extents.map(
          ([offset, length]) => [offset + moved, length] as [number, number],
        ),
      })),
      ...added,
    ];
    const references = of('iref');
    return joinBytes(
      box(ftyp.type, ftyp.body),
      box(
        'meta',
        meta.body.subarray(0, 4),
        ...inside.flatMap(({ type, body }) => {
          if (type === 'iref') return [];
          if (type === 'iloc') {
            return [
              box(
                type,
                body.subarray(0, 6),
                u16(all.length),
                ...all.flatMap(({ id, extents }) => [
                  u16(id),
                  u16(0),
                  u16(extents.length),
                  ...extents.flatMap(([offset, length]) => [
                    u32(offset),
                    u32(length),
                  ]),
                ]),
              ),
            ];
          }
          if (type === 'iinf') {
            return [
              box(
                type,
                body.subarray(0, 4),
                u16(entries.length + items.length),
                ...entries.map((each) => box(each.type, each.body)),
                ...items.map(({ id, entry }) =>
                  box('infe', [2, 0, 0, 0], u16(id), u16(0), entry),
                ),
              ),
            ];
          }
          if (type === 'iprp' && icc !== undefined) {
            return [withColour(body, primary, icc)];
          }
          return [box(type, body)];
        }),
        ...(references || items.length
          ? [
              box(
                'iref',
                references ?? [0, 0, 0, 0],
                ...items.map(({ id }) =>
                  box('cdsc', u16(id), u16(1), u16(primary)),
                ),
              ),
            ]
          : []),
      ),
    );
  };
  // As long whatever the places say: built once to know how far they move.
  const made = build(build(0).length - head.length);
  return {
    head: made,
    tail: items.length
      ? box('mdat', ...items.map(({ data }) => data))
      : new Uint8Array(0),
  };
}
