import { describe, expect, it } from 'vitest';

import { type DicomDecoders, decodeDicom } from '../../src/codecs/dicom-read';
import { decodeLosslessJpeg } from '../../src/codecs/jpeg-lossless';
import { openedKindOf } from '../../src/codecs/opened-file';

const SYNTAX = '1.2.840.10008.1.2';

const u16 = (n: number, little = true) =>
  little ? [n & 255, (n >> 8) & 255] : [(n >> 8) & 255, n & 255];
const u32 = (n: number, little = true) =>
  little
    ? [...u16(n & 0xffff), ...u16(n >>> 16)]
    : [...u16(n >>> 16, false), ...u16(n & 0xffff, false)];
const text = (value: string) =>
  [...(value.length % 2 ? `${value} ` : value)].map((c) => c.charCodeAt(0));

type Value = { tag: number; kind: string; bytes: number[]; open?: boolean };

const us = (tag: number, ...values: number[]): Value => ({
  tag,
  kind: 'US',
  bytes: values.flatMap((each) => u16(each)),
});
const words = (tag: number, kind: string, value: string): Value => ({
  tag,
  kind,
  bytes: text(value),
});

/** A DICOM file of these elements, as a transfer syntax writes them. */
function dicom(values: Value[], syntax = '.1', explicit = true): Uint8Array {
  const element = ({ tag, kind, bytes, open }: Value, told: boolean) => {
    const head = [...u16(tag >>> 16), ...u16(tag & 0xffff)];
    if (!told) return [...head, ...u32(bytes.length), ...bytes];
    const long = ['OB', 'OW', 'SQ', 'UN'].includes(kind);
    return [
      ...head,
      ...text(kind),
      ...(long
        ? [0, 0, ...u32(open ? 0xffffffff : bytes.length)]
        : u16(bytes.length)),
      ...bytes,
    ];
  };
  return Uint8Array.from([
    ...new Array(128).fill(0),
    ...text('DICM'),
    ...element(
      { tag: 0x00020010, kind: 'UI', bytes: text(SYNTAX + syntax) },
      true,
    ),
    ...values.flatMap((value) => element(value, explicit)),
  ]);
}

/** What a picture of this size says of itself. */
const picture = (
  width: number,
  height: number,
  { bits = 8, kind = 'MONOCHROME2', channels = 1, signed = 0 } = {},
): Value[] => [
  us(0x00280002, channels),
  words(0x00280004, 'CS', kind),
  us(0x00280010, height),
  us(0x00280011, width),
  us(0x00280100, bits > 8 ? 16 : 8),
  us(0x00280101, bits),
  us(0x00280102, bits - 1),
  us(0x00280103, signed),
];
const pixels = (bytes: number[], open = false): Value => ({
  tag: 0x7fe00010,
  kind: 'OW',
  bytes,
  open,
});
/** Packed frames: an empty table of them, then each. */
const pieces = (...all: number[][]) =>
  [[], ...all, null].flatMap((each) =>
    each
      ? [0xfe, 0xff, 0x00, 0xe0, ...u32(each.length), ...each]
      : [0xfe, 0xff, 0xdd, 0xe0, 0, 0, 0, 0],
  );

const none = async () => {
  throw new Error('asked for no reason');
};
const read = (bytes: Uint8Array, decoders: Partial<DicomDecoders> = {}) =>
  decodeDicom(bytes, none, { jpeg: none, jp2: none, jls: none, ...decoders });
const reds = (data: Float32Array) =>
  [...data].filter((_, i) => i % 4 === 0).map((v) => Math.round(v * 255));

describe('a DICOM file', () => {
  it('is known by its name after the first 128 bytes, a TIFF there or not', () => {
    const file = dicom([]);
    expect(openedKindOf(file)).toBe('dicom');
    file.set([0x49, 0x49, 42, 0]);
    expect(openedKindOf(file)).toBe('dicom');
  });

  it('shows what its window does, in what its numbers stand for', async () => {
    const values = [
      ...picture(4, 1, { bits: 12, signed: 1 }),
      words(0x00281050, 'DS', '40'),
      words(0x00281051, 'DS', '101'),
      words(0x00281052, 'DS', '-10'),
      words(0x00281053, 'DS', '2'),
      // Below nought in 12 bits; the four over them are another's.
      pixels([-100 & 0xfff, 0, 25 | 0x7000, 60].flatMap((n) => u16(n))),
    ];
    for (const [syntax, explicit] of [
      ['.1', true],
      ['', false],
      // One that says its kinds wrong is read as it is.
      ['.1', false],
    ] as const) {
      const made = await read(dicom(values, syntax, explicit));
      // −10.5 to 89.5: 2n − 10 is −210, −10, 40, 110.
      expect(reds(made.data)).toEqual([0, 1, 129, 255]);
      expect(made.bits).toBe(16);
    }
  });

  it('without one goes from its darkest to its brightest, and may be turned over', async () => {
    const made = await read(
      dicom([
        ...picture(3, 1, { kind: 'MONOCHROME1' }),
        pixels([10, 20, 30, 0]),
      ]),
    );
    expect(reds(made.data)).toEqual([255, 128, 0]);
  });

  it('packed by bytes is unpacked a plane at a time', async () => {
    // Two planes of a byte: the high one the same four times, the low one four of them.
    const rle = [
      ...u32(2),
      ...u32(64),
      ...u32(66),
      ...new Array(52).fill(0),
      ...[253, 1],
      ...[3, 0, 64, 128, 255],
    ];
    const made = await read(
      dicom([...picture(4, 1, { bits: 16 }), pixels(pieces(rle), true)], '.5'),
    );
    expect(reds(made.data)).toEqual([0, 64, 128, 255]);
  });

  it('a palette, and luma with chroma, come in as colors', async () => {
    const table = (tag: number, bytes: number[]): Value => ({
      tag,
      kind: 'OW',
      bytes,
    });
    const mapped = await read(
      dicom([
        ...picture(2, 1, { kind: 'PALETTE COLOR' }),
        ...[1, 2, 3].map((c) => us(0x00281100 + c, 2, 5, 16)),
        table(0x00281201, [0, 0, 255, 255]),
        table(0x00281202, [255, 255, 0, 0]),
        table(0x00281203, [0, 128, 0, 128]),
        pixels([5, 6]),
      ]),
    );
    expect([...mapped.data].map((v) => Math.round(v * 255))).toEqual([
      0, 255, 128, 255, 255, 0, 128, 255,
    ]);
    const luma = await read(
      dicom([
        ...picture(1, 1, { kind: 'YBR_FULL', channels: 3 }),
        pixels([76, 85, 255, 0]),
      ]),
    );
    expect(luma.data[0]).toBeCloseTo(1, 1);
    expect(luma.data[1]).toBeCloseTo(0, 1);
  });

  it('a JPEG in it is told its colors, when it doesn’t say', async () => {
    const asked: Uint8Array[] = [];
    const jpeg = async (bytes: Uint8Array) => {
      asked.push(bytes);
      return { width: 1, height: 1, data: [10, 20, 30, 255] };
    };
    const made = await read(
      dicom(
        [
          ...picture(1, 1, { kind: 'RGB', channels: 3 }),
          pixels(pieces([0xff, 0xd8, 0xff, 0xda, 0, 2, 0, 0]), true),
        ],
        '.4.50',
      ),
      { jpeg },
    );
    // Adobe's marker, whose last byte says they are red, green and blue.
    expect([...asked[0].subarray(2, 4)]).toEqual([0xff, 0xee]);
    expect(asked[0][17]).toBe(0);
    expect(reds(made.data)).toEqual([10]);
  });

  it('says why when it can’t be read, and what it leaves out', async () => {
    await expect(read(dicom([]))).rejects.toThrow('no picture');
    await expect(
      read(dicom([...picture(1, 1), pixels(pieces([0, 0]), true)], '.4.51')),
    ).rejects.toThrow('JPEG of 12 bits');
    const several = await read(
      dicom([
        ...picture(1, 1),
        words(0x00280008, 'IS', '3'),
        pixels([1, 2, 3, 0]),
      ]),
    );
    expect(several.skipped).toHaveLength(1);
  });
});

describe('a lossless JPEG', () => {
  /** Packed as one is, each difference's size a code of five bits. */
  function pack(
    rows: number[][],
    { bits = 12, predictor = 1, every = 0 } = {},
  ): Uint8Array {
    const width = rows[0].length;
    const packed: number[] = [];
    let held = '';
    const flush = () => {
      while (held.length % 8) held += '1';
      for (let i = 0; i < held.length; i += 8) {
        const byte = Number.parseInt(held.slice(i, i + 8), 2);
        packed.push(byte);
        if (byte === 255) packed.push(0);
      }
      held = '';
    };
    let first = 0;
    rows.forEach((row, y) => {
      if (every && y && (y * width) % every === 0) {
        flush();
        packed.push(0xff, 0xd0 + (((y * width) / every - 1) & 7));
        first = y;
      }
      row.forEach((value, x) => {
        const a = row[x - 1];
        const b = rows[y - 1]?.[x];
        const d = rows[y - 1]?.[x - 1];
        const guess =
          y === first
            ? x
              ? a
              : 1 << (bits - 1)
            : !x
              ? b
              : [
                  0,
                  a,
                  b,
                  d,
                  a + b - d,
                  a + ((b - d) >> 1),
                  b + ((a - d) >> 1),
                  (a + b) >> 1,
                ][predictor];
        const gap = value - guess;
        const size = gap ? Math.floor(Math.log2(Math.abs(gap))) + 1 : 0;
        held += size.toString(2).padStart(5, '0');
        if (size) {
          held += (gap > 0 ? gap : gap + (1 << size) - 1)
            .toString(2)
            .padStart(size, '0');
        }
      });
    });
    flush();
    const marker = (code: number, body: number[]) => [
      0xff,
      code,
      ...u16(body.length + 2, false),
      ...body,
    ];
    return Uint8Array.from([
      0xff,
      0xd8,
      ...marker(0xc3, [
        bits,
        ...u16(rows.length, false),
        ...u16(width, false),
        ...[1, 1, 0x11, 0],
      ]),
      ...marker(0xc4, [
        0,
        ...[0, 0, 0, 0, 17, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        ...Array.from({ length: 17 }, (_, i) => i),
      ]),
      ...(every ? marker(0xdd, u16(every, false)) : []),
      ...marker(0xda, [1, 1, 0, predictor, 0, 0]),
      ...packed,
      0xff,
      0xd9,
    ]);
  }
  const rows = Array.from({ length: 6 }, (_, y) =>
    Array.from({ length: 5 }, (_, x) => (x * 977 + y * y * 331) % 4096),
  );

  it('comes back to the number, whichever neighbours foretell it', () => {
    for (const predictor of [1, 2, 3, 4, 5, 6, 7]) {
      const made = decodeLosslessJpeg(pack(rows, { predictor }));
      expect([made.width, made.height, made.bits]).toEqual([5, 6, 12]);
      expect([...made.data]).toEqual(rows.flat());
    }
  });

  it('goes on past the places it starts anew', () => {
    const made = decodeLosslessJpeg(pack(rows, { predictor: 4, every: 10 }));
    expect([...made.data]).toEqual(rows.flat());
  });

  it('broken, says so', () => {
    expect(() => decodeLosslessJpeg(pack(rows).slice(0, 40))).toThrow('broken');
  });
});
