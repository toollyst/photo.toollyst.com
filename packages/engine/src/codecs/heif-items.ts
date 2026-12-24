/*
 * The boxes of a HEIF file (ISO/IEC 23008-12, ISO/IEC 14496-12) and what
 * its `meta` box lists: the pictures and data kept in it as items, where
 * each one's bytes are, the properties each has, and what one says of
 * others (made from them, an alternative to them). Pure.
 */

export type Box = { type: string; start: number; end: number };

/** The four letters at `at`. */
export const boxText = (bytes: Uint8Array, at: number) =>
  String.fromCharCode(bytes[at], bytes[at + 1], bytes[at + 2], bytes[at + 3]);

/**
 * The boxes from `start` to `end`, or null when one runs past the end;
 * `upTo` keeps the ones before it instead (the start of a file, its
 * picture's data cut off).
 */
export function boxesIn(
  bytes: Uint8Array,
  view: DataView,
  start: number,
  end: number,
  upTo = false,
): Box[] | null {
  const boxes: Box[] = [];
  let at = start;
  while (at + 8 <= end) {
    let size = view.getUint32(at);
    const type = boxText(bytes, at + 4);
    let header = 8;
    if (size === 1) {
      if (at + 16 > end) return upTo ? boxes : null;
      size = Number(view.getBigUint64(at + 8));
      header = 16;
    } else if (size === 0) {
      size = end - at;
    }
    if (size < header) return null;
    if (at + size > end) return upTo ? boxes : null;
    boxes.push({ type, start: at + header, end: at + size });
    at += size;
  }
  return boxes;
}

/** A property an item has: its 1-based place in the file's list, and whether a reader must know it. */
export type HeifProperty = { index: number; essential: boolean };

export type HeifItem = {
  id: number;
  type: string;
  hidden: boolean;
  /** What the data of a `mime` item is (XMP: `application/rdf+xml`). */
  content?: string;
};

/** One item's word on others: `dimg` (made from them, in order), `auxl` (its alpha) … */
export type HeifReference = { type: string; from: number; to: number[] };

export type HeifItems = {
  /** The id of the picture the file opens as, and where the file says it. */
  primary: number;
  primaryAt: { at: number; bytes: 2 | 4 };
  /** The file's list of properties, each a box of the file. */
  properties: Box[];
  /** Each item's properties. */
  propertiesOf: Map<number, HeifProperty[]>;
  items: HeifItem[];
  references: HeifReference[];
  /** Where each item's bytes are in the file, in order. */
  placesOf: Map<number, { start: number; end: number }[]>;
  /** The groups of items that are alternatives of one another, the best first (`altr`). */
  alternatives: number[][];
};

/** An unsigned number of `size` bytes (0, 2, 4 or 8). */
const sized = (view: DataView, at: number, size: number) =>
  size === 8
    ? Number(view.getBigUint64(at))
    : size === 4
      ? view.getUint32(at)
      : size === 2
        ? view.getUint16(at)
        : 0;

/** Where each item's bytes are (`iloc`): in the file, or in the `meta` box's own data (`idat`). */
function readPlaces(
  view: DataView,
  iloc: Box,
  idat: Box | undefined,
): HeifItems['placesOf'] {
  const places: HeifItems['placesOf'] = new Map();
  const version = view.getUint8(iloc.start);
  let at = iloc.start + 4;
  const sizes = view.getUint16(at);
  const [offsets, lengths, bases, indexes] = [12, 8, 4, 0].map(
    (shift) => (sizes >> shift) & 15,
  );
  at += 2;
  const count = version < 2 ? view.getUint16(at) : view.getUint32(at);
  at += version < 2 ? 2 : 4;
  for (let i = 0; i < count; i++) {
    const id = version < 2 ? view.getUint16(at) : view.getUint32(at);
    at += version < 2 ? 2 : 4;
    let from = 0;
    let known = true;
    if (version > 0) {
      const method = view.getUint16(at) & 15;
      at += 2;
      known = method === 0 || (method === 1 && !!idat);
      if (method === 1 && idat) from = idat.start;
    }
    // Data in another file (no `dref` here): not read.
    at += 2;
    from += sized(view, at, bases);
    at += bases;
    const extents = view.getUint16(at);
    at += 2;
    const list: { start: number; end: number }[] = [];
    for (let e = 0; e < extents; e++) {
      if (version > 0) at += indexes;
      const start = from + sized(view, at, offsets);
      at += offsets;
      const length = sized(view, at, lengths);
      at += lengths;
      list.push({ start, end: start + length });
    }
    if (known) places.set(id, list);
  }
  return places;
}

/** The text at `at`, up to its nul. */
function textAt(bytes: Uint8Array, at: number, end: number): string {
  const text = bytes.subarray(at, end);
  const nul = text.indexOf(0);
  return new TextDecoder().decode(nul < 0 ? text : text.subarray(0, nul));
}

/** The items' types (`iinf`). */
function readItems(bytes: Uint8Array, view: DataView, iinf: Box): HeifItem[] {
  const short = bytes[iinf.start] === 0;
  const boxes = boxesIn(bytes, view, iinf.start + (short ? 6 : 8), iinf.end);
  return (boxes ?? []).flatMap(({ type, start, end }) => {
    const version = bytes[start];
    if (type !== 'infe' || version < 2) return [];
    const wide = version > 2;
    const at = start + (wide ? 10 : 8);
    const item = {
      id: wide ? view.getUint32(start + 4) : view.getUint16(start + 4),
      type: boxText(bytes, at),
      hidden: (bytes[start + 3] & 1) === 1,
    };
    if (item.type !== 'mime') return [item];
    // Its name, then what it holds.
    const name = textAt(bytes, at + 4, end);
    return [{ ...item, content: textAt(bytes, at + 4 + name.length + 1, end) }];
  });
}

/** What items say of others (`iref`). */
function readReferences(
  bytes: Uint8Array,
  view: DataView,
  iref: Box,
): HeifReference[] {
  const size = bytes[iref.start] === 0 ? 2 : 4;
  const boxes = boxesIn(bytes, view, iref.start + 4, iref.end);
  return (boxes ?? []).map(({ type, start }) => {
    const count = view.getUint16(start + size);
    return {
      type,
      from: sized(view, start, size),
      to: Array.from({ length: count }, (_, k) =>
        sized(view, start + size + 2 + k * size, size),
      ),
    };
  });
}

/** Groups of alternatives (`grpl`'s `altr`). */
function readAlternatives(
  bytes: Uint8Array,
  view: DataView,
  grpl: Box,
): number[][] {
  return (boxesIn(bytes, view, grpl.start, grpl.end) ?? [])
    .filter(({ type }) => type === 'altr')
    .map(({ start }) =>
      Array.from({ length: view.getUint32(start + 8) }, (_, k) =>
        view.getUint32(start + 12 + k * 4),
      ),
    );
}

/** Each item's properties (`ipma`). */
function readAssociations(
  bytes: Uint8Array,
  view: DataView,
  boxes: Box[],
): HeifItems['propertiesOf'] {
  const of: HeifItems['propertiesOf'] = new Map();
  for (const ipma of boxes) {
    const version = bytes[ipma.start];
    const wide = (bytes[ipma.start + 3] & 1) === 1;
    let at = ipma.start + 4;
    const count = view.getUint32(at);
    at += 4;
    for (let e = 0; e < count && at < ipma.end; e++) {
      const item = version < 1 ? view.getUint16(at) : view.getUint32(at);
      at += version < 1 ? 2 : 4;
      const many = bytes[at++];
      const list: HeifProperty[] = [];
      for (let a = 0; a < many; a++) {
        const said = wide ? view.getUint16(at) : bytes[at];
        list.push({
          index: said & (wide ? 0x7fff : 0x7f),
          essential: (said & (wide ? 0x8000 : 0x80)) !== 0,
        });
        at += wide ? 2 : 1;
      }
      of.set(item, list);
    }
  }
  return of;
}

/**
 * What a HEIF file's `meta` box lists, or null when it has none or it is
 * broken. The start of a file will do while it holds the box.
 */
export function heifItemsOf(bytes: Uint8Array): HeifItems | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const top = boxesIn(bytes, view, 0, bytes.length, true);
  const meta = top?.find((box) => box.type === 'meta');
  if (!meta) return null;
  // A full box: its version and flags first.
  const inMeta = boxesIn(bytes, view, meta.start + 4, meta.end);
  const box = (type: string) => inMeta?.find((each) => each.type === type);
  const pitm = box('pitm');
  const iprp = box('iprp');
  if (!pitm || !iprp) return null;
  const inIprp = boxesIn(bytes, view, iprp.start, iprp.end);
  const ipco = inIprp?.find((each) => each.type === 'ipco');
  if (!ipco || !inIprp) return null;
  const properties = boxesIn(bytes, view, ipco.start, ipco.end);
  if (!properties) return null;
  const short = bytes[pitm.start] === 0;
  const [iinf, iref, iloc, idat, grpl] = [
    'iinf',
    'iref',
    'iloc',
    'idat',
    'grpl',
  ].map(box);
  try {
    return {
      primary: sized(view, pitm.start + 4, short ? 2 : 4),
      primaryAt: { at: pitm.start + 4, bytes: short ? 2 : 4 },
      properties,
      propertiesOf: readAssociations(
        bytes,
        view,
        inIprp.filter((each) => each.type === 'ipma'),
      ),
      items: iinf ? readItems(bytes, view, iinf) : [],
      references: iref ? readReferences(bytes, view, iref) : [],
      placesOf: iloc ? readPlaces(view, iloc, idat) : new Map(),
      alternatives: grpl ? readAlternatives(bytes, view, grpl) : [],
    };
  } catch (error) {
    // Numbers that point past the file's end.
    if (error instanceof RangeError) return null;
    throw error;
  }
}
