import { describe, expect, it } from 'vitest';

import {
  type ClippingPath,
  clippedResources,
  clippingPathOf,
  readClippingPath,
  withClippingPath,
} from '../../src/codecs/path-resource';

/** A box with a round hole in it, one corner past the picture's edge. */
const CUT: ClippingPath = {
  name: 'Cut line',
  evenOdd: true,
  path: [
    {
      closed: true,
      points: [
        { x: -0.25, y: 0.1 },
        { x: 0.9, y: 0.1 },
        { x: 0.9, y: 0.75 },
        { x: -0.25, y: 0.75 },
      ],
    },
    {
      closed: true,
      points: [
        {
          x: 0.5,
          y: 0.25,
          in: { x: 0.375, y: 0.25 },
          out: { x: 0.625, y: 0.25 },
        },
        { x: 0.5, y: 0.5, in: { x: 0.625, y: 0.5 }, out: { x: 0.375, y: 0.5 } },
      ],
    },
  ],
};

/** Places to a 16-millionth, as they are kept. */
const near = (read: ClippingPath | null, wanted: ClippingPath) => {
  expect(read?.name).toBe(wanted.name);
  expect(read?.evenOdd).toBe(wanted.evenOdd);
  const round = (path: ClippingPath['path'] = []) =>
    JSON.parse(
      JSON.stringify(path, (_, value) =>
        typeof value === 'number' ? Math.round(value * 1e6) / 1e6 + 0 : value,
      ),
    );
  expect(round(read?.path)).toEqual(round(wanted.path));
};

const bytesOf = async (file: Blob) => new Uint8Array(await file.arrayBuffer());

/** A JPEG's segments and no picture: what it says of itself. */
const jpeg = (...segments: number[][]) =>
  new Blob(
    [
      Uint8Array.from([
        0xff,
        0xd8,
        ...segments.flatMap(([kind, ...data]) => [
          0xff,
          kind,
          (data.length + 2) >> 8,
          (data.length + 2) & 255,
          ...data,
        ]),
        0xff,
        0xda,
        0,
        2,
        1,
        2,
        3,
      ]),
    ],
    { type: 'image/jpeg' },
  );

describe('the path a picture is cut out by', () => {
  it('is among its resources as it was given', () => {
    near(readClippingPath(clippedResources(new Uint8Array(), CUT)), CUT);
    const whole = { ...CUT, evenOdd: false, path: [CUT.path[0]] };
    near(readClippingPath(clippedResources(new Uint8Array(), whole)), whole);
  });

  it('is written in records of 26 bytes, its places in 8.24, down before across', () => {
    const made = clippedResources(new Uint8Array(), CUT);
    const view = new DataView(made.buffer);
    expect(view.getUint16(4)).toBe(2000);
    // "Cut line" and its length, padded: 10 bytes; then how long the rest is.
    expect(view.getUint32(16)).toBe((2 + 2 + 4 + 2) * 26);
    const at = 20 + 3 * 26;
    expect(view.getUint16(at)).toBe(2);
    // Its second of three places is the point itself.
    expect(view.getInt32(at + 10)).toBe(Math.round(0.1 * (1 << 24)));
    expect(view.getInt32(at + 14)).toBe(-0.25 * (1 << 24));
  });

  it('goes in a JPEG beside what it says, in place of one it had, and out of it', async () => {
    const photoshop = [...'Photoshop 3.0\0'].map((c) => c.charCodeAt(0));
    const words = [0x38, 0x42, 0x49, 0x4d, 4, 4, 0, 0, 0, 0, 0, 3, 7, 8, 9, 0];
    const plain = jpeg([0xe0, 1, 2], [0xed, ...photoshop, ...words], [0xe2, 5]);
    expect(await clippingPathOf(plain)).toBeNull();
    expect(await withClippingPath(plain, null)).toBe(plain);
    const cut = await withClippingPath(plain, CUT);
    near(await clippingPathOf(cut), CUT);
    const text = String.fromCharCode(...(await bytesOf(cut)));
    expect(text).toContain(String.fromCharCode(...words));
    expect(text.endsWith(String.fromCharCode(0xff, 0xda, 0, 2, 1, 2, 3))).toBe(
      true,
    );
    const other = { ...CUT, name: 'Other' };
    const again = await withClippingPath(cut, other);
    near(await clippingPathOf(again), other);
    expect(String.fromCharCode(...(await bytesOf(again)))).not.toContain(
      'Cut line',
    );
    const none = await withClippingPath(again, null);
    expect(await clippingPathOf(none)).toBeNull();
    expect(none.size).toBe(plain.size);
  });

  it('is none of a file cut short', async () => {
    const cut = await withClippingPath(jpeg(), CUT);
    expect(await clippingPathOf(cut.slice(0, 60))).toBeNull();
    expect(await clippingPathOf(new Blob(['II*\0']))).toBeNull();
    expect(await clippingPathOf(new Blob())).toBeNull();
  });
});
