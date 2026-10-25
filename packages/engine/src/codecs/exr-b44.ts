import { halfOf } from './exr';
import type { ExrBlock } from './exr-blocks';

/*
 * OpenEXR's B44 and B44A (ImfB44Compressor): each half channel in blocks
 * of 4 × 4 pixels, each block its largest value and 6-bit steps between
 * neighbours (14 bytes; B44A writes a flat block as 3); a channel marked
 * perceptually linear was packed as exp(value / 8) and comes back through
 * its log. Float and UINT channels are kept as they are. Lossy, so the
 * file holds what was packed; this reads exactly that. Pure.
 */

const damaged = () => new Error('This OpenEXR file’s B44 data is damaged.');

/** Every half's value, its bits in, a float out. */
function halfValue(h: number): number {
  const sign = h & 0x8000 ? -1 : 1;
  const exponent = (h >> 10) & 31;
  const mantissa = h & 1023;
  if (exponent === 0) return sign * mantissa * 2 ** -24;
  if (exponent === 31) return mantissa ? Number.NaN : sign * Infinity;
  return sign * (1 + mantissa / 1024) * 2 ** (exponent - 15);
}

let logs: Uint16Array | null = null;

/**
 * Each half's bits as a perceptually linear channel's value
 * (b44ExpLogTable's logTable, which OpenEXR's convertToLinear reads): the
 * compressor kept exp(value / 8), which B44 packs as it packs light.
 */
function logTable(): Uint16Array {
  if (logs) return logs;
  logs = new Uint16Array(65536);
  for (let h = 0; h < 65536; h++) {
    const value = halfValue(h);
    logs[h] =
      !Number.isFinite(value) || value < 0
        ? 0
        : halfOf(Math.fround(8 * Math.log(value)));
  }
  return logs;
}

/** The 16 values of a 14-byte block (unpack14), row by row. */
function unpack14(b: Uint8Array, at: number, s: Uint16Array) {
  s[0] = (b[at] << 8) | b[at + 1];
  const shift = b[at + 2] >> 2;
  const bias = 0x20 << shift;
  const step = (value: number) => ((value & 0x3f) << shift) - bias;
  s[4] = s[0] + step((b[at + 2] << 4) | (b[at + 3] >> 4));
  s[8] = s[4] + step((b[at + 3] << 2) | (b[at + 4] >> 6));
  s[12] = s[8] + step(b[at + 4]);
  s[1] = s[0] + step(b[at + 5] >> 2);
  s[5] = s[4] + step((b[at + 5] << 4) | (b[at + 6] >> 4));
  s[9] = s[8] + step((b[at + 6] << 2) | (b[at + 7] >> 6));
  s[13] = s[12] + step(b[at + 7]);
  s[2] = s[1] + step(b[at + 8] >> 2);
  s[6] = s[5] + step((b[at + 8] << 4) | (b[at + 9] >> 4));
  s[10] = s[9] + step((b[at + 9] << 2) | (b[at + 10] >> 6));
  s[14] = s[13] + step(b[at + 10]);
  s[3] = s[2] + step(b[at + 11] >> 2);
  s[7] = s[6] + step((b[at + 11] << 4) | (b[at + 12] >> 4));
  s[11] = s[10] + step((b[at + 12] << 2) | (b[at + 13] >> 6));
  s[15] = s[14] + step(b[at + 13]);
  for (let i = 0; i < 16; i++) {
    s[i] = s[i] & 0x8000 ? s[i] & 0x7fff : ~s[i];
  }
}

/** A flat block's one value (unpack3). */
function unpack3(b: Uint8Array, at: number, s: Uint16Array) {
  const v = (b[at] << 8) | b[at + 1];
  s.fill(v & 0x8000 ? v & 0x7fff : ~v & 0xffff);
}

/** A B44 or B44A block's bytes, as OpenEXR lays a block out uncompressed. */
export function b44Decode(packed: Uint8Array, block: ExrBlock): Uint8Array {
  const { width, lines, channels } = block;
  // Each channel's samples, its lines one after another: 16-bit words.
  const planes = channels.map(
    (channel) => new Uint16Array((width * lines * channel.size) / 2),
  );
  const s = new Uint16Array(16);
  let at = 0;
  channels.forEach((channel, c) => {
    const plane = planes[c];
    if (channel.type !== 1) {
      // Float and UINT: kept as they were, little-endian.
      const bytes = plane.length * 2;
      if (at + bytes > packed.length) throw damaged();
      const view = new DataView(packed.buffer, packed.byteOffset + at, bytes);
      for (let i = 0; i < plane.length; i++) {
        plane[i] = view.getUint16(i * 2, true);
      }
      at += bytes;
      return;
    }
    const linear = channel.linear ? logTable() : null;
    for (let y = 0; y < lines; y += 4) {
      for (let x = 0; x < width; x += 4) {
        if (at + 3 > packed.length) throw damaged();
        if (packed[at + 2] >= 13 << 2) {
          unpack3(packed, at, s);
          at += 3;
        } else {
          if (at + 14 > packed.length) throw damaged();
          unpack14(packed, at, s);
          at += 14;
        }
        if (linear) for (let i = 0; i < 16; i++) s[i] = linear[s[i]];
        // The block's pixels inside the picture.
        for (let j = 0; j < 4 && y + j < lines; j++) {
          for (let i = 0; i < 4 && x + i < width; i++) {
            plane[(y + j) * width + x + i] = s[j * 4 + i];
          }
        }
      }
    }
  });
  // Back to a line of each channel after another, little-endian.
  const total = planes.reduce((sum, plane) => sum + plane.length, 0);
  const out = new Uint8Array(total * 2);
  const view = new DataView(out.buffer);
  let o = 0;
  for (let y = 0; y < lines; y++) {
    channels.forEach((channel, c) => {
      const words = (width * channel.size) / 2;
      const plane = planes[c];
      for (let x = 0; x < words; x++, o += 2) {
        view.setUint16(o, plane[y * words + x], true);
      }
    });
  }
  return out;
}
