/*
 * TrueType and OpenType collections (.ttc, .otc): several faces in one
 * file sharing tables, as many installed fonts come (Helvetica, Avenir on a
 * Mac). A browser and opentype.js read one face; this takes one out as a
 * font file of its own, by its PostScript name. No dependencies.
 */

/** Whether the bytes are a font collection. */
export function isFontCollection(bytes: ArrayBuffer): boolean {
  if (bytes.byteLength < 12) return false;
  const view = new DataView(bytes);
  return view.getUint32(0) === 0x74746366; // 'ttcf'
}

type Table = { tag: number; checksum: number; offset: number; length: number };

/** A face's tables, from its table directory at `at`. */
function tablesAt(view: DataView, at: number) {
  const version = view.getUint32(at);
  const count = view.getUint16(at + 4);
  const tables: Table[] = [];
  for (let i = 0; i < count; i++) {
    const record = at + 12 + i * 16;
    tables.push({
      tag: view.getUint32(record),
      checksum: view.getUint32(record + 4),
      offset: view.getUint32(record + 8),
      length: view.getUint32(record + 12),
    });
  }
  return { version, tables };
}

const NAME = 0x6e616d65; // 'name'
const POSTSCRIPT_NAME = 6;

/** A face's PostScript name, from its `name` table; null when it has none. */
function postscriptNameOf(view: DataView, tables: Table[]): string | null {
  const table = tables.find((each) => each.tag === NAME);
  if (!table) return null;
  const at = table.offset;
  const count = view.getUint16(at + 2);
  const strings = at + view.getUint16(at + 4);
  for (let i = 0; i < count; i++) {
    const record = at + 6 + i * 12;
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
 * of its own (its tables copied after a table directory of its own). The
 * first face when none has that name; null when the bytes are not a
 * collection.
 */
export function faceOfCollection(
  bytes: ArrayBuffer,
  name: string,
): ArrayBuffer | null {
  if (!isFontCollection(bytes)) return null;
  const view = new DataView(bytes);
  const faces = view.getUint32(8);
  if (!faces) return null;
  const directories: number[] = [];
  for (let i = 0; i < faces; i++) directories.push(view.getUint32(12 + i * 4));
  const face =
    directories
      .map((at) => tablesAt(view, at))
      .find(({ tables }) => postscriptNameOf(view, tables) === name) ??
    tablesAt(view, directories[0]);
  const { version, tables } = face;
  const count = tables.length;
  const head = 12 + count * 16;
  const padded = (length: number) => (length + 3) & ~3;
  const size = tables.reduce((sum, table) => sum + padded(table.length), head);
  const out = new Uint8Array(size);
  const write = new DataView(out.buffer);
  // The directory's search fields, as the spec works them out.
  let power = 1;
  let log = 0;
  while (power * 2 <= count) {
    power *= 2;
    log += 1;
  }
  write.setUint32(0, version);
  write.setUint16(4, count);
  write.setUint16(6, power * 16);
  write.setUint16(8, log);
  write.setUint16(10, count * 16 - power * 16);
  let offset = head;
  const source = new Uint8Array(bytes);
  tables.forEach((table, i) => {
    const record = 12 + i * 16;
    write.setUint32(record, table.tag);
    write.setUint32(record + 4, table.checksum);
    write.setUint32(record + 8, offset);
    write.setUint32(record + 12, table.length);
    out.set(source.subarray(table.offset, table.offset + table.length), offset);
    offset += padded(table.length);
  });
  return out.buffer;
}
