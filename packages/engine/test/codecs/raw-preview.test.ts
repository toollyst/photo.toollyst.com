import { describe, expect, it } from 'vitest';

import { rawPreview } from '../../src/codecs/raw-preview';

/*
 * RAW files as their cameras lay them out, with nothing but the places of
 * their pictures. Real files of 24 cameras were read once by hand
 * (docs/build/items/S-40.md).
 */

/** A JPEG's start, enough to say how large it is; `frame` is its kind. */
const jpeg = (width: number, height: number, frame = 0xc0) => [
  ...[0xff, 0xd8, 0xff, 0xe0, 0, 4, 1, 2],
  ...[0xff, frame, 0, 11, 8, height >> 8, height & 255],
  ...[width >> 8, width & 255, 3, 0, 0, 0, 0, 0, 0, 0],
];

const le16 = (n: number) => [n & 255, n >> 8];
const le32 = (n: number) => [...le16(n & 0xffff), ...le16(n >>> 16)];
const be32 = (n: number) => le32(n).reverse();
const text = (words: string) => [...words].map((each) => each.charCodeAt(0));

type Tag = [tag: number, type: 3 | 4 | 7, count: number, value: number];

const ifd = (tags: Tag[], next = 0) => [
  ...le16(tags.length),
  ...tags.flatMap(([tag, type, count, value]) => [
    ...le16(tag),
    ...le16(type),
    ...le32(count),
    ...le32(value),
  ]),
  ...le32(next),
];

/** Bytes with each part at its place. */
const laid = (size: number, parts: [number, number[]][]) => {
  const bytes = new Uint8Array(size);
  for (const [at, part] of parts) bytes.set(part, at);
  return new Blob([bytes]);
};

const read = async (file: Blob, least = 1120) => {
  const found = await rawPreview(file, least);
  if (!found) return null;
  const head = new Uint8Array(await found.picture.arrayBuffer());
  return {
    size: found.size,
    largest: found.largest,
    orientation: found.orientation,
    starts: [head[0], head[1]],
  };
};

const HEAD = [...text('II'), 42, 0, ...le32(8)];

describe('rawPreview', () => {
  it('takes the smallest that is large enough, never the sensor’s own data', async () => {
    const file = laid(2000, [
      [0, HEAD],
      [
        8,
        ifd(
          [
            [0x112, 3, 1, 6],
            [0x14a, 4, 2, 400],
            // A small one for the camera's list.
            [0x201, 4, 1, 1000],
            [0x202, 4, 1, 40],
          ],
          0,
        ),
      ],
      [400, [...le32(500), ...le32(600)]],
      // The whole photo, and the screen's.
      [
        500,
        ifd(
          [
            [0x201, 4, 1, 1100],
            [0x202, 4, 1, 40],
          ],
          700,
        ),
      ],
      // The sensor, as a lossless JPEG.
      [
        600,
        ifd([
          [0x111, 4, 1, 1200],
          [0x117, 4, 1, 40],
        ]),
      ],
      [
        700,
        ifd([
          [0x111, 4, 1, 1300],
          [0x117, 4, 1, 40],
        ]),
      ],
      [1000, jpeg(160, 120)],
      [1100, jpeg(5568, 3712)],
      [1200, jpeg(5600, 3728, 0xc3)],
      [1300, jpeg(1620, 1080)],
    ]);
    expect(await read(file)).toEqual({
      size: { width: 1620, height: 1080 },
      largest: { width: 5568, height: 3712 },
      orientation: 6,
      starts: [0xff, 0xd8],
    });
    // Larger than all but one, and larger than any.
    expect((await read(file, 2000))?.size.width).toBe(5568);
    expect((await read(file, 9000))?.size.width).toBe(5568);
  });

  it('reads the one Panasonic keeps as a value', async () => {
    const file = laid(600, [
      [0, [...text('II'), 0x55, 0, ...le32(8)]],
      [8, ifd([[0x2e, 7, 60, 400]])],
      [400, jpeg(1920, 1440)],
    ]);
    expect((await read(file))?.size).toEqual({ width: 1920, height: 1440 });
  });

  it.each([
    ['OLYMPUS\0', 8],
    ['OM SYSTEM\0\0\0', 12],
  ])('reads the one %s names in its maker note', async (name, start) => {
    const note = 300;
    const file = laid(1200, [
      [0, [...text('IIRO'), ...le32(8)]],
      [
        8,
        ifd([
          [0x112, 3, 1, 1],
          [0x8769, 4, 1, 200],
        ]),
      ],
      [200, ifd([[0x927c, 7, 500, note]])],
      [note, [...text(name), ...text('II'), 3, 0]],
      [note + start + 4, ifd([[0x2020, 4, 1, 100]])],
      // Places in the note are counted from its start.
      [
        note + 100,
        ifd([
          [0x101, 4, 1, 400],
          [0x102, 4, 1, 40],
        ]),
      ],
      [note + 400, jpeg(3200, 2400)],
    ]);
    expect((await read(file))?.size).toEqual({ width: 3200, height: 2400 });
  });

  it('reads Fujifilm’s head, whose picture says how it was held', async () => {
    const file = laid(400, [
      [0, text('FUJIFILMCCD-RAW 0201')],
      [84, [...be32(200), ...be32(40)]],
      [200, jpeg(4416, 2944)],
    ]);
    expect(await read(file)).toMatchObject({
      size: { width: 4416, height: 2944 },
      orientation: null,
    });
  });

  it('reads Canon’s boxes', async () => {
    const box = (type: string, inside: number[]) => [
      ...be32(inside.length + 8),
      ...text(type),
      ...inside,
    ];
    const uuid = (id: string, inside: number[]) =>
      box('uuid', [
        ...(id.match(/../g) ?? []).map((each) => Number.parseInt(each, 16)),
        ...inside,
      ]);
    const says = [...HEAD, ...ifd([[0x112, 3, 1, 8]])];
    const preview = jpeg(1620, 1080);
    const file = new Blob([
      new Uint8Array([
        ...box('ftyp', text('crx \0\0\0\x01crx isom')),
        ...box(
          'moov',
          uuid('85c0b687820f11e08111f4ce462b6a48', box('CMT1', says)),
        ),
        ...uuid('eaf42b5e1c984b88b9fbb7dc406e4d16', [
          ...[0, 0, 0, 0, 0, 0, 0, 1],
          ...box('PRVW', [
            ...[0, 0, 0, 0, 0, 1, 6, 0x54, 4, 0x38, 0, 1],
            ...be32(preview.length),
            ...preview,
          ]),
        ]),
        ...box('mdat', [...jpeg(6000, 4000), ...new Array(40).fill(7)]),
      ]),
    ]);
    expect(await read(file)).toEqual({
      size: { width: 1620, height: 1080 },
      largest: { width: 6000, height: 4000 },
      orientation: 8,
      starts: [0xff, 0xd8],
    });
  });

  it('is none when the file has none, is damaged or is something else', async () => {
    expect(await read(new Blob(['not a RAW']))).toBeNull();
    expect(await read(new Blob([new Uint8Array(4000)]))).toBeNull();
    // Directories that name themselves and places past the end.
    const round = laid(400, [
      [0, HEAD],
      [
        8,
        ifd(
          [
            [0x14a, 4, 1, 8],
            [0x201, 4, 1, 90_000],
            [0x202, 4, 1, 90_000],
          ],
          8,
        ),
      ],
    ]);
    expect(await read(round)).toBeNull();
  });
});
