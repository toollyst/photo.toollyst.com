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

/** Reads the file a chunk at a time, so a large one is never in memory twice. */
export async function crc32(blob: Blob): Promise<number> {
  let c = 0xffffffff;
  const reader = blob.stream().getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    for (let i = 0; i < value.length; i++) {
      c = CRC_TABLE[(c ^ value[i]) & 0xff] ^ (c >>> 8);
    }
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

export async function createZip(entries: ZipEntry[]): Promise<Blob> {
  const encoder = new TextEncoder();
  const [time, day] = dosDateTime(new Date());
  const parts: BlobPart[] = [];
  const central: Uint8Array<ArrayBuffer>[] = [];
  let offset = 0;

  for (const entry of entries) {
    const name = encoder.encode(entry.name);
    const size = entry.blob.size;
    const crc = await crc32(entry.blob);

    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true); // version needed
    local.setUint16(6, 0x0800, true); // UTF-8 names
    local.setUint16(8, 0, true); // stored
    local.setUint16(10, time, true);
    local.setUint16(12, day, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, size, true);
    local.setUint32(22, size, true);
    local.setUint16(26, name.length, true);
    parts.push(local.buffer, name, entry.blob);

    const header = new DataView(new ArrayBuffer(46));
    header.setUint32(0, 0x02014b50, true);
    header.setUint16(4, 20, true);
    header.setUint16(6, 20, true);
    header.setUint16(8, 0x0800, true);
    header.setUint16(10, 0, true);
    header.setUint16(12, time, true);
    header.setUint16(14, day, true);
    header.setUint32(16, crc, true);
    header.setUint32(20, size, true);
    header.setUint32(24, size, true);
    header.setUint16(28, name.length, true);
    header.setUint32(42, offset, true);
    central.push(new Uint8Array(header.buffer), name);

    offset += 30 + name.length + size;
  }

  const directory = central.reduce((sum, part) => sum + part.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, entries.length, true);
  end.setUint16(10, entries.length, true);
  end.setUint32(12, directory, true);
  end.setUint32(16, offset, true);
  return new Blob([...parts, ...central, end.buffer], {
    type: 'application/zip',
  });
}

/** Deflated files (method 8), as other apps write them, through the platform's own inflater. */
async function inflate(data: Blob): Promise<Blob> {
  const stream = data
    .stream()
    .pipeThrough(new DecompressionStream('deflate-raw'));
  return new Response(stream).blob();
}

/**
 * The files in a ZIP, by name: stored ones, and deflated ones as other apps
 * write them. Each is checked against its CRC. Throws when it isn't a ZIP
 * this reads.
 */
export async function readZip(zip: Blob): Promise<Map<string, Blob>> {
  const decoder = new TextDecoder();
  // The end record is in the last 22 bytes, plus a comment of up to 64 KB.
  const tailStart = Math.max(0, zip.size - 22 - 0xffff);
  const tail = new DataView(await zip.slice(tailStart).arrayBuffer());
  let end = -1;
  for (let at = tail.byteLength - 22; at >= 0; at--) {
    if (tail.getUint32(at, true) === 0x06054b50) {
      end = at;
      break;
    }
  }
  if (end < 0) throw new Error('This is not a ZIP file.');
  const count = tail.getUint16(end + 10, true);
  const size = tail.getUint32(end + 12, true);
  const start = tail.getUint32(end + 16, true);
  const directory = new DataView(
    await zip.slice(start, start + size).arrayBuffer(),
  );
  const files = new Map<string, Blob>();
  let at = 0;
  for (let index = 0; index < count; index++) {
    if (directory.getUint32(at, true) !== 0x02014b50) {
      throw new Error('This ZIP file is damaged.');
    }
    const method = directory.getUint16(at + 10, true);
    const crc = directory.getUint32(at + 16, true);
    const packed = directory.getUint32(at + 20, true);
    const nameLength = directory.getUint16(at + 28, true);
    const extra = directory.getUint16(at + 30, true);
    const comment = directory.getUint16(at + 32, true);
    const offset = directory.getUint32(at + 42, true);
    const name = decoder.decode(
      new Uint8Array(directory.buffer, at + 46, nameLength),
    );
    at += 46 + nameLength + extra + comment;
    if (name.endsWith('/')) continue;
    const local = new DataView(
      await zip.slice(offset, offset + 30).arrayBuffer(),
    );
    if (local.getUint32(0, true) !== 0x04034b50) {
      throw new Error('This ZIP file is damaged.');
    }
    const from =
      offset + 30 + local.getUint16(26, true) + local.getUint16(28, true);
    const data = zip.slice(from, from + packed);
    const file =
      method === 0 ? data : method === 8 ? await inflate(data) : null;
    if (!file)
      throw new Error('This ZIP file is packed in a way not read here.');
    if ((await crc32(file)) !== crc) {
      throw new Error('This ZIP file is damaged.');
    }
    files.set(name, file);
  }
  return files;
}
