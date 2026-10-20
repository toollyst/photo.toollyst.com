/*
 * Installed font files made readable: a face taken out of a collection
 * (.ttc, .otc: several faces sharing tables, as many come on a Mac), and a
 * character map opentype.js can't read (Apple's trimmed format 6 in
 * Helvetica, say) written again as one format 12 map. The browser and
 * opentype.js then read the same face. No dependencies.
 */

type Table = { tag: number; checksum: number; data: Uint8Array };

/** Whether the bytes are a font collection. */
export function isFontCollection(bytes: ArrayBuffer): boolean {
  if (bytes.byteLength < 12) return false;
  return new DataView(bytes).getUint32(0) === 0x74746366; // 'ttcf'
}

/** A face's version and tables, from its table directory at `at`. */
function readFace(bytes: ArrayBuffer, at = 0) {
  const view = new DataView(bytes);
  const version = view.getUint32(at);
  const count = view.getUint16(at + 4);
  const tables: Table[] = [];
  for (let i = 0; i < count; i++) {
    const record = at + 12 + i * 16;
    const offset = view.getUint32(record + 8);
    const length = view.getUint32(record + 12);
    tables.push({
      tag: view.getUint32(record),
      checksum: view.getUint32(record + 4),
      data: new Uint8Array(bytes, offset, length),
    });
  }
  return { version, tables };
}

/** A font file of a face's tables, after a table directory of its own. */
function writeFace(version: number, tables: Table[]): ArrayBuffer {
  const sorted = [...tables].sort((a, b) => a.tag - b.tag);
  const count = sorted.length;
  const head = 12 + count * 16;
  const padded = (length: number) => (length + 3) & ~3;
  const size = sorted.reduce(
    (sum, table) => sum + padded(table.data.length),
    head,
  );
  const out = new Uint8Array(size);
  const view = new DataView(out.buffer);
  // The directory's search fields, as the spec works them out.
  let power = 1;
  let log = 0;
  while (power * 2 <= count) {
    power *= 2;
    log += 1;
  }
  view.setUint32(0, version);
  view.setUint16(4, count);
  view.setUint16(6, power * 16);
  view.setUint16(8, log);
  view.setUint16(10, count * 16 - power * 16);
  let offset = head;
  sorted.forEach((table, i) => {
    const record = 12 + i * 16;
    view.setUint32(record, table.tag);
    view.setUint32(record + 4, table.checksum);
    view.setUint32(record + 8, offset);
    view.setUint32(record + 12, table.data.length);
    out.set(table.data, offset);
    offset += padded(table.data.length);
  });
  return out.buffer;
}

const tagOf = (name: string) =>
  [...name].reduce((tag, char) => tag * 256 + char.charCodeAt(0), 0);
const NAME = tagOf('name');
const CMAP = tagOf('cmap');
const POSTSCRIPT_NAME = 6;

const viewOf = (data: Uint8Array) =>
  new DataView(data.buffer, data.byteOffset, data.byteLength);

/** A face's PostScript name, from its `name` table; null when it has none. */
function postscriptNameOf(tables: Table[]): string | null {
  const table = tables.find((each) => each.tag === NAME);
  if (!table) return null;
  const view = viewOf(table.data);
  const count = view.getUint16(2);
  const strings = view.getUint16(4);
  for (let i = 0; i < count; i++) {
    const record = 6 + i * 12;
    if (view.getUint16(record + 6) !== POSTSCRIPT_NAME) continue;
    const platform = view.getUint16(record);
    const length = view.getUint16(record + 8);
    const start = strings + view.getUint16(record + 10);
    let name = '';
    if (platform === 0 || platform === 3) {
      // UTF-16, big-endian.
      for (let j = 0; j + 1 < length; j += 2) {
        name += String.fromCharCode(view.getUint16(start + j));
      }
    } else {
      // A PostScript name is ASCII.
      for (let j = 0; j < length; j++) {
        name += String.fromCharCode(view.getUint8(start + j));
      }
    }
    if (name) return name;
  }
  return null;
}

/**
 * The face of a collection whose PostScript name is `name`, as a font file
 * of its own. The first face when none has that name; null when the bytes
 * are not a collection.
 */
export function faceOfCollection(
  bytes: ArrayBuffer,
  name: string,
): ArrayBuffer | null {
  if (!isFontCollection(bytes)) return null;
  const view = new DataView(bytes);
  const faces = view.getUint32(8);
  if (!faces) return null;
  const all = Array.from({ length: faces }, (_, i) =>
    readFace(bytes, view.getUint32(12 + i * 4)),
  );
  const face =
    all.find(({ tables }) => postscriptNameOf(tables) === name) ?? all[0];
  return writeFace(face.version, face.tables);
}

/** The formats of character map opentype.js reads. */
const READ = new Set([0, 4, 12, 14]);

/** Whether a character map subtable maps Unicode: platform 0, or Windows' Unicode ones. */
const isUnicode = (platform: number, encoding: number) =>
  platform === 0 || (platform === 3 && (encoding === 1 || encoding === 10));

/** Adds a subtable's characters to `map` (the first map to name one wins). */
function readSubtable(view: DataView, at: number, map: Map<number, number>) {
  const set = (code: number, glyph: number) => {
    if (glyph && !map.has(code)) map.set(code, glyph);
  };
  const format = view.getUint16(at);
  if (format === 0) {
    for (let code = 0; code < 256; code++)
      set(code, view.getUint8(at + 6 + code));
  } else if (format === 4) {
    const segments = view.getUint16(at + 6) / 2;
    const ends = at + 14;
    const starts = ends + segments * 2 + 2;
    const deltas = starts + segments * 2;
    const ranges = deltas + segments * 2;
    for (let s = 0; s < segments; s++) {
      const end = view.getUint16(ends + s * 2);
      const start = view.getUint16(starts + s * 2);
      const delta = view.getInt16(deltas + s * 2);
      const range = view.getUint16(ranges + s * 2);
      for (let code = start; code <= end && code !== 0xffff; code++) {
        if (!range) {
          set(code, (code + delta) & 0xffff);
          continue;
        }
        const glyph = view.getUint16(
          ranges + s * 2 + range + (code - start) * 2,
        );
        if (glyph) set(code, (glyph + delta) & 0xffff);
      }
    }
  } else if (format === 6) {
    const first = view.getUint16(at + 6);
    const count = view.getUint16(at + 8);
    for (let i = 0; i < count; i++)
      set(first + i, view.getUint16(at + 10 + i * 2));
  } else if (format === 10) {
    const first = view.getUint32(at + 12);
    const count = view.getUint32(at + 16);
    for (let i = 0; i < count; i++)
      set(first + i, view.getUint16(at + 20 + i * 2));
  } else if (format === 12 || format === 13) {
    const groups = view.getUint32(at + 12);
    for (let g = 0; g < groups; g++) {
      const group = at + 16 + g * 12;
      const start = view.getUint32(group);
      const end = view.getUint32(group + 4);
      const glyph = view.getUint32(group + 8);
      for (let code = start; code <= end; code++) {
        set(code, format === 12 ? glyph + (code - start) : glyph);
      }
    }
  }
}

/** One Windows Unicode (3, 10) format 12 map of every character. */
function format12(map: Map<number, number>): Uint8Array {
  const codes = [...map.keys()].sort((a, b) => a - b);
  const groups: [number, number, number][] = [];
  for (const code of codes) {
    const glyph = map.get(code) as number;
    const last = groups.at(-1);
    if (last && code === last[1] + 1 && glyph === last[2] + (code - last[0])) {
      last[1] = code;
    } else {
      groups.push([code, code, glyph]);
    }
  }
  const length = 16 + groups.length * 12;
  const out = new Uint8Array(12 + length);
  const view = new DataView(out.buffer);
  view.setUint16(2, 1);
  view.setUint16(4, 3);
  view.setUint16(6, 10);
  view.setUint32(8, 12);
  view.setUint16(12, 12);
  view.setUint32(16, length);
  view.setUint32(24, groups.length);
  groups.forEach(([start, end, glyph], i) => {
    const at = 28 + i * 12;
    view.setUint32(at, start);
    view.setUint32(at + 4, end);
    view.setUint32(at + 8, glyph);
  });
  return out;
}

/**
 * A font file whose character map opentype.js can read: as it is when its
 * Unicode maps are all of formats it reads, else with one format 12 map of
 * every character they name. Null when the bytes are not a font file.
 */
export function withReadableCmap(bytes: ArrayBuffer): ArrayBuffer | null {
  if (bytes.byteLength < 12) return null;
  const { version, tables } = readFace(bytes);
  const cmap = tables.find((each) => each.tag === CMAP);
  if (!cmap) return bytes;
  const view = viewOf(cmap.data);
  const count = view.getUint16(2);
  const subtables: { platform: number; encoding: number; at: number }[] = [];
  for (let i = 0; i < count; i++) {
    const record = 4 + i * 8;
    subtables.push({
      platform: view.getUint16(record),
      encoding: view.getUint16(record + 2),
      at: view.getUint32(record + 4),
    });
  }
  if (subtables.every(({ at }) => READ.has(view.getUint16(at)))) return bytes;
  const map = new Map<number, number>();
  for (const { platform, encoding, at } of subtables) {
    if (isUnicode(platform, encoding)) readSubtable(view, at, map);
  }
  if (!map.size) return bytes;
  return writeFace(
    version,
    tables.map((table) =>
      table === cmap ? { ...table, data: format12(map) } : table,
    ),
  );
}

/**
 * An installed font's bytes as the browser and opentype.js both read them:
 * its own face out of a collection, its character map readable.
 */
export function readableFace(bytes: ArrayBuffer, name: string): ArrayBuffer {
  const face = isFontCollection(bytes)
    ? (faceOfCollection(bytes, name) ?? bytes)
    : bytes;
  return withReadableCmap(face) ?? face;
}
