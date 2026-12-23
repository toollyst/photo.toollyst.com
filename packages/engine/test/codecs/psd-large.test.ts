import { afterEach, describe, expect, it, vi } from 'vitest';

import { type FilePart, sizeOf } from '../../src/codecs/blob-parts';
import type { Deflater } from '../../src/codecs/deflate';
import type { FloatPicture } from '../../src/codecs/float-picture';
import { layoutOf } from '../../src/codecs/psd-channels';
import { deepenPsd, deepPsdParts } from '../../src/codecs/psd-deep';
import { encodePsd, psdParts } from '../../src/codecs/psd-file';
import { readPsdComposite, readPsdLayers } from '../../src/codecs/psd-float';
import {
  laidOut,
  PSD_MOST,
  PsdTooLarge,
  PsdWriter,
} from '../../src/codecs/psd-writer';

/*
 * A Photoshop file past what a PSD holds (RT-188): its 4-byte lengths
 * wrapped with no error before, so a large deep file came out corrupt.
 * Now the writer refuses a number that doesn't fit its field, and the
 * file is a PSB (8-byte lengths) when any length or the whole file passes
 * 2 GB, as Photoshop saves one, decided from the channels as encoded. The
 * sizes past 2 and 4 GiB come from a deflate that reports them without
 * holding them; the file's parts are read where they are real.
 */

const GiB = 2 ** 30;
/** `n` GiB, whole bytes. */
const gib = (n: number) => Math.round(n * GiB);

/** Bytes that say they are `length` long and hold none. */
const claimed = (length: number) =>
  Object.defineProperty(new Uint8Array(0), 'length', { value: length });

/** A deflater whose every channel says it is `length` bytes. */
const packing = (length: number): Deflater => ({
  pack: async () => claimed(length),
  open: () => ({
    push: async () => new Uint8Array(0),
    finish: async () => claimed(length),
    abort: () => {},
  }),
});

/** A Blob that is as large as its parts say they are. */
class ClaimingBlob extends Blob {
  constructor(parts: BlobPart[] = [], options?: BlobPropertyBag) {
    super(parts, options);
    const size = parts.reduce(
      (sum, part) => sum + sizeOf(part as Uint8Array | Blob),
      0,
    );
    Object.defineProperty(this, 'size', { value: size });
  }
}

/** Makes every Blob a claiming one for the test. */
const claimBlobs = () => vi.stubGlobal('Blob', ClaimingBlob);

/** A part that is bytes. */
const bytesOf = (part: FilePart) => {
  if (part instanceof Blob) throw new Error('This part is a Blob.');
  return part;
};

/** Long blocks of additional info in a PSB (the format's, and cinf). */
const LONG = new Set(['LMsk', 'Lr16', 'Lr32', 'Layr', 'lnk2', 'FXid']);

/**
 * The structure of a file from its parts, without the data they only claim:
 * the header, every length the file states, where each part is.
 */
function structureOf(file: PsdWriter) {
  const starts: number[] = [];
  let total = 0;
  for (const part of file.parts) {
    starts.push(total);
    total += sizeOf(part);
  }
  expect(total).toBe(file.length);
  /** `n` bytes at `at`, from real parts only. */
  const read = (at: number, n: number) => {
    const out = new Uint8Array(n);
    let k = 0;
    while (k + 1 < starts.length && starts[k + 1] <= at) k++;
    for (let got = 0; got < n; k++) {
      const part = file.parts[k];
      if (part instanceof Blob || part.byteLength !== part.length) {
        throw new Error(`Read inside claimed bytes at ${at}.`);
      }
      const from = at + got - starts[k];
      const take = Math.min(n - got, part.length - from);
      out.set(part.subarray(from, from + take), got);
      got += take;
    }
    return new DataView(out.buffer);
  };
  const text = (at: number) =>
    String.fromCharCode(...new Uint8Array(read(at, 4).buffer as ArrayBuffer));
  expect(text(0)).toBe('8BPS');
  const version = read(4, 2).getUint16(0);
  const big = version === 2;
  const length = (at: number, wide: boolean) =>
    wide ? Number(read(at, 8).getBigUint64(0)) : read(at, 4).getUint32(0);
  let at = 26;
  at += 4 + length(at, false); // color mode data
  at += 4 + length(at, false); // image resources
  const section = length(at, big);
  at += big ? 8 : 4;
  const sectionEnd = at + section;
  const info = length(at, big);
  at += (big ? 8 : 4) + info;
  at += 4 + length(at, false); // global layer mask
  const blocks: { signature: string; key: string; length: number }[] = [];
  const channels: number[][] = [];
  while (at < sectionEnd) {
    const signature = text(at);
    const key = text(at + 4);
    const wide = signature === '8B64' || (big && LONG.has(key));
    const size = length(at + 8, wide);
    const body = at + (wide ? 16 : 12);
    blocks.push({ signature, key, length: size });
    if (key === 'Lr16' || key === 'Lr32') {
      // The layer info: records, then each channel's data by its length.
      let p = body;
      const count = Math.abs(read(p, 2).getInt16(0));
      p += 2;
      for (let k = 0; k < count; k++) {
        const n = read(p + 16, 2).getUint16(0);
        p += 18;
        const lengths: number[] = [];
        for (let c = 0; c < n; c++) {
          lengths.push(length(p + 2, big));
          p += big ? 10 : 6;
        }
        p += 12;
        p += 4 + length(p, false); // extra data
        channels.push(lengths);
      }
      for (const lengths of channels) {
        for (const n of lengths) {
          expect(read(p, 2).getUint16(0)).toBeLessThanOrEqual(3);
          p += n;
        }
      }
      expect(body + size - p).toBeLessThan(4); // padded to 4
    }
    at = body + size + (size & 1);
  }
  expect(at).toBe(sectionEnd);
  return { version, section, blocks, channels, image: sectionEnd };
}

const picture = (width: number, height: number, seed = 1): FloatPicture => {
  const data = new Float32Array(width * height * 4);
  let s = seed;
  for (let i = 0; i < data.length; i++) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    data[i] = i % 4 === 3 ? 1 : s / 2 ** 32;
  }
  return { width, height, data };
};

const document = picture(6, 4);
const two = [
  { name: 'Background ☀', picture: document, left: 0, top: 0, id: 1 },
  { name: 'Top', picture: picture(3, 2, 5), left: 1, top: 1, id: 2 },
];

describe('the Photoshop writer’s numbers', () => {
  it('refuses a number that does not fit its field, never wraps it', () => {
    const w = new PsdWriter();
    expect(() => w.u32(2 ** 32)).toThrow(RangeError);
    expect(() => w.u32(2 ** 32 + 8)).toThrow(/32-bit/);
    expect(() => w.u32(-1)).toThrow(RangeError);
    expect(() => w.u32(1.5)).toThrow(RangeError);
    expect(() => w.u16(65536)).toThrow(RangeError);
    expect(() => w.i16(32768)).toThrow(RangeError);
    expect(() => w.i32(2 ** 31)).toThrow(RangeError);
    expect(() => w.u8(256)).toThrow(RangeError);
    expect(w.length).toBe(0);
    w.u32(2 ** 32 - 1);
    expect([...bytesOf(w.parts[0])]).toEqual([255, 255, 255, 255]);
  });

  it('writes a length in 4 bytes in a PSD up to 2 GB, in 8 in a PSB', () => {
    const w = new PsdWriter();
    w.size(PSD_MOST, false);
    expect(() => w.size(PSD_MOST + 1, false)).toThrow(PsdTooLarge);
    expect(() => w.size(2 ** 32 + 8, false)).toThrow(/PSB/);
    w.size(2 ** 32 + 8, true);
    expect(w.parts.map((p) => [...bytesOf(p)])).toEqual([
      [0x7f, 255, 255, 255],
      [0, 0, 0, 1, 0, 0, 0, 8],
    ]);
  });

  it('lays a file out as a PSD unless a length or the whole file passes 2 GB', () => {
    const sized = (length: number, lengthField: number) => (big: boolean) => {
      const file = new PsdWriter();
      file.u16(big ? 2 : 1);
      file.size(lengthField, big);
      file.push(claimed(length));
      return file;
    };
    const version = (file: PsdWriter) => bytesOf(file.parts[0])[1];
    expect(version(laidOut(sized(GiB, GiB)))).toBe(1);
    // A length past 2 GB.
    expect(version(laidOut(sized(GiB, gib(3))))).toBe(2);
    // No length past it, but the file.
    expect(version(laidOut(sized(gib(3), 1)))).toBe(2);
    expect(() => laidOut(sized(gib(3), 1), false)).toThrow(PsdTooLarge);
    expect(version(laidOut(sized(1, 1), true))).toBe(2);
  });
});

afterEach(() => vi.unstubAllGlobals());

describe('encodePsd past 2 GB', () => {
  for (const [what, each, layers] of [
    ['past 4 GiB in all', gib(0.6), two],
    ['between 2 and 4 GiB in all', gib(0.3), two],
    ['one channel past 4 GiB', 2 ** 32 + 8, two.slice(0, 1)],
  ] as const) {
    it(`is a PSB with 8-byte lengths: ${what}`, async () => {
      claimBlobs();
      const file = await psdParts(document, {
        depth: 32,
        layers,
        deflater: packing(each),
      });
      const read = structureOf(file);
      expect(read.version).toBe(2);
      expect(read.blocks.map((b) => [b.signature, b.key])).toEqual([
        ['8B64', 'Lr32'],
      ]);
      // Each channel: its compression, then what deflate made.
      expect(read.channels).toEqual(layers.map(() => Array(4).fill(2 + each)));
      const data = layers.length * 4 * (2 + each);
      expect(read.blocks[0].length).toBeGreaterThan(data);
      expect(read.section).toBeGreaterThan(data);
      expect(read.section).toBeGreaterThan(2 ** 31);
      // The own image, raw, after the section: the file's end.
      expect(file.length - read.image).toBe(2 + 3 * 6 * 4 * 4);
    });
  }

  it('stays a PSD below 2 GB, its lengths as they are', async () => {
    claimBlobs();
    const each = gib(0.2);
    const file = await psdParts(document, {
      depth: 16,
      layers: two,
      deflater: packing(each),
    });
    const read = structureOf(file);
    expect(read.version).toBe(1);
    expect(read.blocks.map((b) => [b.signature, b.key])).toEqual([
      ['8BIM', 'Lr16'],
    ]);
    expect(read.channels).toEqual([
      Array(4).fill(2 + each),
      Array(4).fill(2 + each),
    ]);
  });

  it('refuses a PSD past 2 GB when asked for one', async () => {
    claimBlobs();
    await expect(
      psdParts(document, {
        depth: 32,
        layers: two,
        big: false,
        deflater: packing(GiB),
      }),
    ).rejects.toThrow(/PSB/);
  });

  for (const depth of [8, 16, 32] as const) {
    it(`a small ${depth}-bit PSB opens in the engine's reader as it was written`, async () => {
      const see = picture(5, 3, 9);
      see.data[3] = 0.25;
      const layers = [
        { name: 'Background', picture: document, left: 0, top: 0 },
        { name: 'See ☀', picture: see, left: 2, top: -1, opacity: 0.5 },
      ];
      const bytes = new Uint8Array(
        await (
          await encodePsd(document, {
            depth,
            layers,
            big: true,
            transfer: 'as-given',
          })
        ).arrayBuffer(),
      );
      expect(layoutOf(bytes)?.big).toBe(true);
      const read = await readPsdLayers(bytes);
      expect(read.map((l) => [l.name, l.left, l.top])).toEqual([
        ['Background', 0, 0],
        ['See ☀', 2, -1],
      ]);
      const step = depth === 8 ? 1 / 255 : depth === 16 ? 1 / 65535 : 0;
      for (const [k, { picture: given }] of layers.entries()) {
        const got = read[k].picture?.data ?? new Float32Array();
        expect(got.length).toBe(given.data.length);
        for (let i = 0; i < got.length; i++) {
          expect(Math.abs(got[i] - given.data[i])).toBeLessThanOrEqual(step);
        }
      }
      const composite = readPsdComposite(bytes).data;
      for (let i = 0; i < composite.length; i++) {
        expect(Math.abs(composite[i] - document.data[i])).toBeLessThanOrEqual(
          step,
        );
      }
    });
  }
});

/** Bytes with `block` put in at `at`, the lengths around it grown to hold it. */
function insert(
  bytes: Uint8Array,
  at: number,
  block: Uint8Array,
  grow: number[],
) {
  const out = new Uint8Array(bytes.length + block.length);
  out.set(bytes.subarray(0, at));
  out.set(block, at);
  out.set(bytes.subarray(at), at + block.length);
  const view = new DataView(out.buffer);
  for (const field of grow) {
    view.setUint32(field, view.getUint32(field) + block.length);
  }
  return out;
}

/** An additional info block of a PSD: 8BIM, its key, its 4-byte length, its data. */
function block(key: string, data: number[]) {
  const out = new Uint8Array(12 + data.length);
  out.set(Array.from(`8BIM${key}`, (c) => c.charCodeAt(0)));
  new DataView(out.buffer).setUint32(8, data.length);
  out.set(data, 12);
  return out;
}

/**
 * The 8-bit PSD the app writes before it goes deeper, with a long block
 * (as a PSB has them) in its first layer record, before its Unicode name,
 * and one ("lnk2", linked files) after the global layer mask.
 */
async function eightBit(): Promise<Uint8Array> {
  let bytes = new Uint8Array(
    await (await encodePsd(document, { depth: 8, layers: two })).arrayBuffer(),
  );
  const layout = layoutOf(bytes);
  if (!layout?.layerInfo) throw new Error('No layers.');
  const view = new DataView(bytes.buffer);
  const section = layout.layers[0];
  // The first record's extra data: mask, blending ranges, name, then blocks.
  let at = layout.layerInfo[0] + 2 + 18 + 4 * 6 + 12;
  const extra = at;
  at += 4;
  at += 4 + view.getUint32(at);
  at += 4 + view.getUint32(at);
  at += (bytes[at] + 4) & ~3;
  bytes = insert(bytes, at, block('FXid', [1, 2, 3, 4, 5, 6, 7, 8]), [
    section,
    section + 4,
    extra,
  ]);
  const tail = layoutOf(bytes)?.image ?? 0;
  return insert(bytes, tail, block('lnk2', [9, 8, 7, 6]), [section]);
}

describe('deepenPsd past 2 GB', () => {
  it('makes a PSD a PSB with 8-byte lengths, its long blocks widened', async () => {
    const source = await eightBit();
    claimBlobs();
    const file = await deepPsdParts(
      source,
      { depth: 32, layers: new Map(two.map((l) => [l.id, l])) },
      packing(gib(0.6)),
    );
    const read = structureOf(file);
    expect(read.version).toBe(2);
    expect(read.blocks.map((b) => [b.signature, b.key, b.length])).toEqual([
      ['8B64', 'Lr32', read.blocks[0].length],
      ['8B64', 'lnk2', 4],
    ]);
    expect(read.channels).toEqual([
      Array(4).fill(2 + gib(0.6)),
      Array(4).fill(2 + gib(0.6)),
    ]);
    expect(read.section).toBeGreaterThan(2 ** 32);
  });

  it('stays a PSD below 2 GB', async () => {
    const file = await deepPsdParts(
      await eightBit(),
      { depth: 16 },
      packing(gib(0.1)),
    );
    const read = structureOf(file);
    expect(read.version).toBe(1);
    expect(read.blocks.map((b) => [b.signature, b.key])).toEqual([
      ['8BIM', 'Lr16'],
      ['8BIM', 'lnk2'],
    ]);
  });

  it('a small PSD made a PSB opens in the engine’s reader, everything else kept', async () => {
    const source = await eightBit();
    const bytes = new Uint8Array(
      await (
        await deepenPsd(source, {
          depth: 32,
          layers: new Map(two.map((l) => [l.id, l])),
          composite: document,
          big: true,
        })
      ).arrayBuffer(),
    );
    const layout = layoutOf(bytes);
    expect([layout?.big, layout?.depth]).toEqual([true, 32]);
    const read = await readPsdLayers(bytes);
    // The Unicode name read past the long block before it.
    expect(read.map((l) => [l.name, l.left, l.top])).toEqual([
      ['Background ☀', 0, 0],
      ['Top', 1, 1],
    ]);
    const text = new TextDecoder('latin1').decode(bytes);
    expect(text).toContain(
      '8B64FXid\0\0\0\0\0\0\0\b\x01\x02\x03\x04\x05\x06\x07\x08',
    );
    expect(text).toContain('8B64lnk2\0\0\0\0\0\0\0\x04\t\b\x07\x06');
    expect(text).not.toContain('8BIMFXid');
  });
});
