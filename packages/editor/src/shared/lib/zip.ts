import { fittedFileName } from '@photo/doc';
import { renderEngine } from '@photo/engine';

import { eachOf } from './each-of';

/*
 * A minimal ZIP writer and reader. Images are already compressed, so files
 * are stored as they are (method 0), which keeps this small and fast. The ZIP is a Blob
 * made of the files' own Blobs: nothing is copied, so saving hundreds of
 * large photos needs no more memory than the photos already use.
 */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

/** The running CRC `c` carried over `bytes`. */
function crcOver(c: number, bytes: Uint8Array) {
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return c;
}

/** The CRC-32 of bytes in memory (a PNG chunk's). */
export function crc32Of(bytes: Uint8Array): number {
  return (crcOver(0xffffffff, bytes) ^ 0xffffffff) >>> 0;
}

/** A file read at once rather than a chunk at a time, bytes. */
const SMALL = 1024 * 1024;
/** How many files' CRCs are made at once: the device answers many small ones sooner. */
const AT_ONCE = 32;

/** Reads the file a chunk at a time, so a large one is never in memory twice. */
export async function crc32(blob: Blob): Promise<number> {
  if (blob.size <= SMALL) {
    return crc32Of(new Uint8Array(await blob.arrayBuffer()));
  }
  let c = 0xffffffff;
  const reader = blob.stream().getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    c = crcOver(c, value);
  }
  return (c ^ 0xffffffff) >>> 0;
}

/** Date and time in the MS-DOS format ZIP uses. */
function dosDateTime(date: Date): [time: number, day: number] {
  const time =
    (date.getHours() << 11) |
    (date.getMinutes() << 5) |
    Math.floor(date.getSeconds() / 2);
  const day =
    ((date.getFullYear() - 1980) << 9) |
    ((date.getMonth() + 1) << 5) |
    date.getDate();
  return [time, day];
}

export type ZipEntry = { name: string; blob: Blob };

/** A file as the ZIP's headers say it: its name, its size and its CRC. */
export type ZipFile = { name: string; size: number; crc: number };

/*
 * ZIP64 (APPNOTE 4.5.3): a size or an offset of 4 GB or more, or more than
 * 65,535 files, doesn't fit the classic fields. Those fields then say
 * 0xFFFFFFFF (0xFFFF), and the real values are in a ZIP64 extra field (a
 * file's) or the ZIP64 end records (the directory's). A ZIP that needs
 * none of it is written as before, as every app reads it.
 */

const MAX16 = 0xffff;
const MAX32 = 0xffffffff;
const ZIP64_EXTRA = 0x0001;

/** Version needed to extract: 2.0, or 4.5 with ZIP64. */
const versionFor = (zip64: boolean) => (zip64 ? 45 : 20);

/** Bytes of their own, as a Blob takes them. */
type Bytes = Uint8Array<ArrayBuffer>;

/** A ZIP64 extra field holding `values` (8 bytes each), or none. */
function zip64Extra(values: number[]): Bytes {
  if (!values.length) return new Uint8Array(0);
  const view = new DataView(new ArrayBuffer(4 + values.length * 8));
  view.setUint16(0, ZIP64_EXTRA, true);
  view.setUint16(2, values.length * 8, true);
  values.forEach((value, i) => {
    view.setBigUint64(4 + i * 8, BigInt(value), true);
  });
  return new Uint8Array(view.buffer);
}

const join = (parts: Uint8Array[]): Bytes => {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
};

/**
 * The bytes of a ZIP of stored files around their data: each file's local
 * header (name and extra field included), to go right before its data,
 * and the directory and end records, to go after the last. Only sizes and
 * CRCs are needed, never the files.
 */
export function zipParts(
  files: readonly ZipFile[],
  date = new Date(),
): { locals: Bytes[]; directory: Bytes } {
  const encoder = new TextEncoder();
  const [time, day] = dosDateTime(date);
  const locals: Bytes[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;

  for (const file of files) {
    // Each part of the path fits a file system's name (RT-163).
    const name = encoder.encode(
      file.name.split('/').map(fittedFileName).join('/'),
    );
    // The name's length is two bytes: past them the archive would be broken.
    if (name.length > 0xffff)
      throw new Error('A file’s path is too long for a ZIP.');
    const { size, crc } = file;
    const big = size >= MAX32;

    const localExtra = zip64Extra(big ? [size, size] : []);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, versionFor(big), true); // version needed
    local.setUint16(6, 0x0800, true); // UTF-8 names
    local.setUint16(8, 0, true); // stored
    local.setUint16(10, time, true);
    local.setUint16(12, day, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, big ? MAX32 : size, true);
    local.setUint32(22, big ? MAX32 : size, true);
    local.setUint16(26, name.length, true);
    local.setUint16(28, localExtra.length, true);
    const head = join([new Uint8Array(local.buffer), name, localExtra]);
    locals.push(head);

    const far = offset >= MAX32;
    const extra = zip64Extra([
      ...(big ? [size, size] : []),
      ...(far ? [offset] : []),
    ]);
    const header = new DataView(new ArrayBuffer(46));
    header.setUint32(0, 0x02014b50, true);
    header.setUint16(4, versionFor(big || far), true);
    header.setUint16(6, versionFor(big || far), true);
    header.setUint16(8, 0x0800, true);
    header.setUint16(10, 0, true);
    header.setUint16(12, time, true);
    header.setUint16(14, day, true);
    header.setUint32(16, crc, true);
    header.setUint32(20, big ? MAX32 : size, true);
    header.setUint32(24, big ? MAX32 : size, true);
    header.setUint16(28, name.length, true);
    header.setUint16(30, extra.length, true);
    header.setUint32(42, far ? MAX32 : offset, true);
    central.push(new Uint8Array(header.buffer), name, extra);

    offset += head.length + size;
  }

  const size = central.reduce((sum, part) => sum + part.length, 0);
  const count = files.length;
  const zip64 = count >= MAX16 || size >= MAX32 || offset >= MAX32;
  const records: Uint8Array[] = [];
  if (zip64) {
    // The ZIP64 end of central directory record, then its locator.
    const record = new DataView(new ArrayBuffer(56));
    record.setUint32(0, 0x06064b50, true);
    record.setBigUint64(4, BigInt(44), true); // the size of what follows
    record.setUint16(12, 45, true);
    record.setUint16(14, 45, true);
    record.setBigUint64(24, BigInt(count), true);
    record.setBigUint64(32, BigInt(count), true);
    record.setBigUint64(40, BigInt(size), true);
    record.setBigUint64(48, BigInt(offset), true);
    const locator = new DataView(new ArrayBuffer(20));
    locator.setUint32(0, 0x07064b50, true);
    locator.setBigUint64(8, BigInt(offset + size), true);
    locator.setUint32(16, 1, true); // disks
    records.push(new Uint8Array(record.buffer), new Uint8Array(locator.buffer));
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, zip64 ? MAX16 : count, true);
  end.setUint16(10, zip64 ? MAX16 : count, true);
  end.setUint32(12, zip64 ? MAX32 : size, true);
  end.setUint32(16, zip64 ? MAX32 : offset, true);
  return {
    locals,
    directory: join([...central, ...records, new Uint8Array(end.buffer)]),
  };
}

export async function createZip(entries: readonly ZipEntry[]): Promise<Blob> {
  const files: ZipFile[] = [];
  await eachOf(entries, AT_ONCE, async ({ name, blob }, index) => {
    files[index] = { name, size: blob.size, crc: await crc32(blob) };
  });
  const { locals, directory } = zipParts(files);
  return new Blob(
    [...entries.flatMap((entry, i) => [locals[i], entry.blob]), directory],
    { type: 'application/zip' },
  );
}

/** The most deflate packs into a byte: a run of one value, 258 bytes a code. */
const MOST_DEFLATED = 1032;

/**
 * Deflated files (method 8), as other apps write them, inflated by the
 * engine's file workers, never on this thread (it takes seconds for a
 * large one): stopped as soon as one unpacks past the size its ZIP says (a
 * deflate bomb), and refused unless it is that size.
 */
async function inflate(data: Blob, size: number): Promise<Blob> {
  const file = await renderEngine.inflate(data, { raw: true, most: size });
  if (!file || file.size !== size) throw damaged();
  return file;
}

/** A file as the ZIP's directory lists it. */
export type ZipListing = {
  name: string;
  method: number;
  crc: number;
  /** Its size in the ZIP. */
  packed: number;
  /** Its size unpacked, as the directory says. */
  unpacked: number;
  /** Where its local header starts. */
  offset: number;
};

const damaged = () => new Error('This ZIP file is damaged.');

const read64 = (view: DataView, at: number) => {
  const value = view.getBigUint64(at, true);
  if (value > BigInt(Number.MAX_SAFE_INTEGER)) throw damaged();
  return Number(value);
};

/**
 * The files a ZIP's directory lists, in order: only its end and directory
 * are read. Throws when it isn't a ZIP this reads.
 */
export async function listZip(zip: Blob): Promise<ZipListing[]> {
  const decoder = new TextDecoder();
  // The end record is in the last 22 bytes, plus a comment of up to 64 KB.
  const tailStart = Math.max(0, zip.size - 22 - MAX16);
  const tail = new DataView(await zip.slice(tailStart).arrayBuffer());
  let end = -1;
  for (let at = tail.byteLength - 22; at >= 0; at--) {
    if (tail.getUint32(at, true) === 0x06054b50) {
      end = at;
      break;
    }
  }
  if (end < 0) throw new Error('This is not a ZIP file.');
  let count = tail.getUint16(end + 10, true);
  let size = tail.getUint32(end + 12, true);
  let start = tail.getUint32(end + 16, true);
  if (count === MAX16 || size === MAX32 || start === MAX32) {
    // ZIP64: the locator right before the end record says where its record is.
    const at = tailStart + end - 20;
    if (at < 0) throw damaged();
    const locator = new DataView(await zip.slice(at, at + 20).arrayBuffer());
    if (locator.getUint32(0, true) !== 0x07064b50) throw damaged();
    const from = read64(locator, 8);
    const record = new DataView(await zip.slice(from, from + 56).arrayBuffer());
    if (record.byteLength < 56 || record.getUint32(0, true) !== 0x06064b50) {
      throw damaged();
    }
    count = read64(record, 32);
    size = read64(record, 40);
    start = read64(record, 48);
  }
  const directory = new DataView(
    await zip.slice(start, start + size).arrayBuffer(),
  );
  const listed: ZipListing[] = [];
  let at = 0;
  for (let index = 0; index < count; index++) {
    if (
      at + 46 > directory.byteLength ||
      directory.getUint32(at, true) !== 0x02014b50
    ) {
      throw damaged();
    }
    const method = directory.getUint16(at + 10, true);
    const crc = directory.getUint32(at + 16, true);
    let packed = directory.getUint32(at + 20, true);
    let unpacked = directory.getUint32(at + 24, true);
    const nameLength = directory.getUint16(at + 28, true);
    const extraLength = directory.getUint16(at + 30, true);
    const comment = directory.getUint16(at + 32, true);
    let offset = directory.getUint32(at + 42, true);
    const name = decoder.decode(
      new Uint8Array(directory.buffer, at + 46, nameLength),
    );
    // The ZIP64 extra field holds, in order, those that didn't fit.
    let extra = at + 46 + nameLength;
    const extraEnd = extra + extraLength;
    while (extra + 4 <= extraEnd) {
      const id = directory.getUint16(extra, true);
      const length = directory.getUint16(extra + 2, true);
      if (id === ZIP64_EXTRA) {
        let field = extra + 4;
        const next = () => {
          if (field + 8 > extra + 4 + length) throw damaged();
          const value = read64(directory, field);
          field += 8;
          return value;
        };
        if (unpacked === MAX32) unpacked = next();
        if (packed === MAX32) packed = next();
        if (offset === MAX32) offset = next();
      }
      extra += 4 + length;
    }
    at = extraEnd + comment;
    listed.push({ name, method, crc, packed, unpacked, offset });
  }
  return listed;
}

/**
 * One file of a ZIP: a stored one, or a deflated one as other apps write
 * them. It is checked against its CRC and the size the directory says, so
 * it never unpacks past it.
 */
export async function readZipped(
  zip: Blob,
  { method, crc, packed, unpacked, offset }: ZipListing,
): Promise<Blob> {
  // Stored is as packed; deflate never packs past its most.
  if (method === 0 ? unpacked !== packed : unpacked > packed * MOST_DEFLATED) {
    throw damaged();
  }
  const local = new DataView(
    await zip.slice(offset, offset + 30).arrayBuffer(),
  );
  if (local.byteLength < 30 || local.getUint32(0, true) !== 0x04034b50) {
    throw damaged();
  }
  const from =
    offset + 30 + local.getUint16(26, true) + local.getUint16(28, true);
  const data = zip.slice(from, from + packed);
  const file =
    method === 0 ? data : method === 8 ? await inflate(data, unpacked) : null;
  if (!file) throw new Error('This ZIP file is packed in a way not read here.');
  if ((await crc32(file)) !== crc) throw damaged();
  return file;
}

/**
 * The files in a ZIP, by name (those `wanted`, all unless said), each as
 * `readZipped` reads it. Throws when it isn't a ZIP this reads.
 */
export async function readZip(
  zip: Blob,
  wanted: (name: string) => boolean = () => true,
): Promise<Map<string, Blob>> {
  const files = new Map<string, Blob>();
  for (const listing of await listZip(zip)) {
    const { name } = listing;
    if (name.endsWith('/') || !wanted(name)) continue;
    files.set(name, await readZipped(zip, listing));
  }
  return files;
}
