import { type SoundSource, silence, toStereo } from './pcm';

/*
 * AIFF and AIFF-C, which the library that opens the other files doesn't
 * read: a header of chunks, then plain samples, big-endian or (from a Mac)
 * little-endian. They are read from the file as they are asked for.
 */

/** One sample at a byte offset, −1–1. */
type ReadSample = (view: DataView, at: number) => number;

const whole = (bits: number, little: boolean): ReadSample | null => {
  switch (Math.ceil(bits / 8)) {
    case 1:
      return (view, at) => view.getInt8(at) / 0x80;
    case 2:
      return (view, at) => view.getInt16(at, little) / 0x8000;
    case 3:
      return little
        ? (view, at) =>
            ((view.getInt8(at + 2) << 16) | view.getUint16(at, true)) / 0x800000
        : (view, at) =>
            ((view.getInt8(at) << 16) | view.getUint16(at + 1)) / 0x800000;
    case 4:
      return (view, at) => view.getInt32(at, little) / 0x80000000;
    default:
      return null;
  }
};

/** What AIFF-C calls the ways its samples are kept. */
function readerOf(kind: string, bits: number): [ReadSample, number] | null {
  const bytes = Math.ceil(bits / 8);
  const by = (read: ReadSample | null, size: number) =>
    read ? ([read, size] as [ReadSample, number]) : null;
  switch (kind.toLowerCase()) {
    case 'none':
    case 'twos':
      return by(whole(bits, false), bytes);
    case 'sowt':
      return by(whole(bits, true), bytes);
    case 'raw ':
      return [(view, at) => view.getUint8(at) / 0x80 - 1, 1];
    case 'in24':
      return by(whole(24, false), 3);
    case 'in32':
      return by(whole(32, false), 4);
    case 'fl32':
      return [(view, at) => view.getFloat32(at), 4];
    case 'fl64':
      return [(view, at) => view.getFloat64(at), 8];
    default:
      return null;
  }
}

/** An 80-bit number, as its rate is kept. */
function extended(view: DataView, at: number): number {
  const exponent = (view.getUint16(at) & 0x7fff) - 16383;
  const high = view.getUint32(at + 2);
  const low = view.getUint32(at + 6);
  return high * 2 ** (exponent - 31) + low * 2 ** (exponent - 63);
}

export type AiffSound = SoundSource & {
  channels: number;
  /** Seconds. */
  duration: number;
};

/** An AIFF file's sound; null when the file is another kind. Throws when it is kept in a way not read here. */
export async function openAiff(file: Blob): Promise<AiffSound | null> {
  const word = (view: DataView, at: number) =>
    String.fromCharCode(...new Uint8Array(view.buffer, at, 4));
  const bytesAt = async (from: number, count: number) =>
    new DataView(await file.slice(from, from + count).arrayBuffer());
  const head = await bytesAt(0, 12);
  if (head.byteLength < 12 || word(head, 0) !== 'FORM') return null;
  const form = word(head, 8);
  if (form !== 'AIFF' && form !== 'AIFC') return null;

  let about: {
    channels: number;
    bits: number;
    rate: number;
    kind: string;
  } | null = null;
  let data: { from: number; bytes: number } | null = null;
  for (let at = 12; at + 8 <= file.size && !(about && data); ) {
    const chunk = await bytesAt(at, 8 + 22);
    const name = word(chunk, 0);
    const size = chunk.getUint32(4);
    if (name === 'COMM') {
      about = {
        channels: chunk.getUint16(8),
        bits: chunk.getUint16(14),
        rate: extended(chunk, 16),
        kind: form === 'AIFC' ? word(chunk, 26) : 'NONE',
      };
    } else if (name === 'SSND') {
      const skip = 8 + chunk.getUint32(8);
      data = { from: at + 8 + skip, bytes: size - skip };
    }
    at += 8 + size + (size % 2);
  }
  if (!about?.channels || !(about.rate > 0) || !data) {
    throw new Error('This AIFF file has no sound in it.');
  }
  const { channels, rate, kind } = about;
  const reader = readerOf(kind, about.bits);
  if (!reader) throw new Error(`AIFF (${kind.trim()})`);
  const [sample, bytes] = reader;
  const frame = bytes * channels;
  const start = data.from;
  const total = Math.floor(Math.min(data.bytes, file.size - start) / frame);
  return {
    channels,
    rate,
    duration: total / rate,
    async read(from, count) {
      const out = silence(count);
      const first = Math.max(0, from);
      const last = Math.min(total, from + count);
      if (last <= first) return out;
      const view = await bytesAt(start + first * frame, (last - first) * frame);
      const each = Array.from({ length: channels }, (_, c) => {
        const into = new Float32Array(last - first);
        for (let i = 0; i < into.length; i++) {
          into[i] = sample(view, i * frame + c * bytes);
        }
        return into;
      });
      toStereo(each).forEach((side, s) => {
        out[s].set(side, first - from);
      });
      return out;
    },
  };
}
