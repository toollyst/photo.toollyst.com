/*
 * An animated PNG from PNG files, one a frame (as a canvas encodes them):
 * the first file's header, an animation control chunk, and each frame's
 * image data under a frame control chunk (the first frame's as IDAT, so a
 * viewer that can't animate shows it; the rest as fdAT). Full colors and
 * alpha, no palette. Pure: bytes in, bytes out.
 */

const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

/** CRC-32 of `bytes`, as PNG chunks check theirs. */
export function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 255] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

export type PngChunk = { type: string; data: Uint8Array };

/** A PNG file's chunks, in order. */
export function pngChunks(bytes: Uint8Array): PngChunk[] {
  if (!SIGNATURE.every((b, i) => bytes[i] === b)) {
    throw new Error('Not a PNG file.');
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const chunks: PngChunk[] = [];
  let at = 8;
  while (at + 8 <= bytes.length) {
    const length = view.getUint32(at);
    const type = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
    chunks.push({ type, data: bytes.subarray(at + 8, at + 8 + length) });
    at += 12 + length;
    if (type === 'IEND') break;
  }
  return chunks;
}

/** One chunk as bytes: its length, type, data and CRC. */
export function chunkBytes(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

export type ApngFrame = {
  /** The frame as a PNG file, the size of the first. */
  png: Uint8Array;
  /** How long it shows, in milliseconds. */
  delay: number;
};

/** The frames as one animated PNG, played `loop` times (0 forever). */
export function encodeApng(frames: ApngFrame[], loop: number): Uint8Array {
  if (!frames.length) throw new Error('An animation needs a frame.');
  const parts: Uint8Array[] = [Uint8Array.from(SIGNATURE)];
  const first = pngChunks(frames[0].png);
  const header = first.find((chunk) => chunk.type === 'IHDR');
  if (!header) throw new Error('A frame has no PNG header.');
  const headerView = new DataView(
    header.data.buffer,
    header.data.byteOffset,
    header.data.byteLength,
  );
  const width = headerView.getUint32(0);
  const height = headerView.getUint32(4);
  parts.push(chunkBytes('IHDR', header.data));
  const control = new Uint8Array(8);
  new DataView(control.buffer).setUint32(0, frames.length);
  new DataView(control.buffer).setUint32(
    4,
    Math.max(0, Math.min(0x7fffffff, Math.round(loop))),
  );
  parts.push(chunkBytes('acTL', control));
  let sequence = 0;
  frames.forEach((frame, index) => {
    const chunks = index === 0 ? first : pngChunks(frame.png);
    const own = chunks.find((chunk) => chunk.type === 'IHDR');
    if (own) {
      const view = new DataView(
        own.data.buffer,
        own.data.byteOffset,
        own.data.byteLength,
      );
      if (view.getUint32(0) !== width || view.getUint32(4) !== height) {
        throw new Error('Every frame must be the size of the first.');
      }
    }
    const fcTL = new Uint8Array(26);
    const view = new DataView(fcTL.buffer);
    view.setUint32(0, sequence++);
    view.setUint32(4, width);
    view.setUint32(8, height);
    view.setUint32(12, 0);
    view.setUint32(16, 0);
    // The delay as a fraction: milliseconds over 1000.
    view.setUint16(20, Math.max(1, Math.min(65535, Math.round(frame.delay))));
    view.setUint16(22, 1000);
    // Each frame replaces the canvas: cleared after, drawn over nothing.
    fcTL[24] = 1;
    fcTL[25] = 0;
    parts.push(chunkBytes('fcTL', fcTL));
    for (const chunk of chunks) {
      if (chunk.type !== 'IDAT') continue;
      if (index === 0) {
        parts.push(chunkBytes('IDAT', chunk.data));
        continue;
      }
      const data = new Uint8Array(4 + chunk.data.length);
      new DataView(data.buffer).setUint32(0, sequence++);
      data.set(chunk.data, 4);
      parts.push(chunkBytes('fdAT', data));
    }
  });
  parts.push(chunkBytes('IEND', new Uint8Array(0)));
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}
