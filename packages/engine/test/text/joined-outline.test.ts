import * as harfbuzz from 'harfbuzzjs';
import { Font, Glyph, Path, parse } from 'opentype.js';
import { beforeAll, describe, expect, test } from 'vitest';

import { pathExtent } from '../../src/core/path/vector-path';
import {
  type HarfBuzz,
  readFrom,
  readyToShape,
  sfntOf,
  useShaper,
} from '../../src/layers/text/harfbuzz';
import {
  isOutlineProblem,
  type OutlineFont,
  textOutline,
} from '../../src/layers/text/outline';

/*
 * Arabic as outlines, in a font made in code: beh is a box 800 tall by
 * itself, 600 where it starts a word, 400 within one and 200 at its end,
 * so its shape says which it is.
 */

const BEH = 'ب';
const IMAGE = { width: 1000, height: 1000 };
const TALL = { alone: 800, init: 600, medi: 400, fina: 200 };

function joinedFont(): ArrayBuffer {
  const box = (name: string, tall: number, unicode?: number) => {
    const path = new Path();
    path.moveTo(0, 0);
    path.lineTo(500, 0);
    path.lineTo(500, tall);
    path.lineTo(0, tall);
    path.close();
    return new Glyph({ name, unicode, advanceWidth: 500, path });
  };
  const font = new Font({
    familyName: 'Joined',
    styleName: 'Regular',
    unitsPerEm: 1000,
    ascender: 800,
    descender: -200,
    glyphs: [
      new Glyph({ name: '.notdef', advanceWidth: 500, path: new Path() }),
      new Glyph({
        name: 'space',
        unicode: 32,
        advanceWidth: 250,
        path: new Path(),
      }),
      box('beh', TALL.alone, BEH.codePointAt(0)),
      box('beh.init', TALL.init),
      box('beh.medi', TALL.medi),
      box('beh.fina', TALL.fina),
    ],
  });
  // In the order of their names, as the writer takes them.
  for (const [tag, by] of [
    ['fina', 5],
    ['init', 3],
    ['medi', 4],
  ] as const) {
    font.substitution.addSingle(tag, { sub: 2, by }, 'arab');
  }
  return font.toArrayBuffer();
}

let font: OutlineFont;
beforeAll(async () => {
  useShaper(harfbuzz as unknown as HarfBuzz);
  const bytes = joinedFont();
  font = readFrom(parse(bytes) as unknown as OutlineFont, bytes);
  expect(await readyToShape([font])).toBe(true);
});

/** Each letter's height, from the left, in a text 100 px tall. */
const heights = (text: string, runs: object[] = []) => {
  const made = textOutline(
    {
      text,
      font: 'g:Joined',
      weight: 400,
      size: 10,
      color: '#000000',
      lineHeight: 1.2,
      position: 'free',
      fit: 'wrap',
      placement: { x: 0, y: 0, width: 1, height: 1, rotation: 0 },
      background: 'transparent',
      outline: 'transparent',
      runs,
    },
    IMAGE,
    [{ font, ranges: null }],
  );
  if (isOutlineProblem(made)) throw new Error(made.problem);
  return made.path
    .map((part) => pathExtent([part]))
    .sort((a, b) => a.x - b.x)
    .map(({ x, height }) => [Math.round(x + made.cx), Math.round(height * 10)]);
};

describe('joined writing as outlines', () => {
  test('each letter in the shape it has among the others, from the right', () => {
    expect(heights(BEH.repeat(3))).toEqual([
      [850, TALL.fina],
      [900, TALL.medi],
      [950, TALL.init],
    ]);
    expect(heights(BEH)).toEqual([[950, TALL.alone]]);
  });

  test('in the same shapes where the color changes within the word', () => {
    expect(
      heights(BEH.repeat(3), [{ start: 1, end: 2, color: '#ff0000' }]),
    ).toEqual(heights(BEH.repeat(3)));
  });
});

test('a WOFF is unpacked into the font it was', async () => {
  const sfnt = new Uint8Array(joinedFont());
  const from = new DataView(sfnt.buffer);
  const count = from.getUint16(4);
  // Its tables as they are, in a WOFF's own directory; one deflated.
  const tables = await Promise.all(
    Array.from({ length: count }, async (_, i) => {
      const at = 12 + i * 16;
      const [offset, length] = [
        from.getUint32(at + 8),
        from.getUint32(at + 12),
      ];
      const own = sfnt.slice(offset, offset + length);
      const packed = new Uint8Array(
        await new Response(
          new Blob([own])
            .stream()
            .pipeThrough(new CompressionStream('deflate')),
        ).arrayBuffer(),
      );
      const data = packed.length < own.length ? packed : own;
      return {
        tag: from.getUint32(at),
        sum: from.getUint32(at + 4),
        length,
        data,
      };
    }),
  );
  let size = 44 + count * 20;
  const places = tables.map(({ data }) => {
    const at = size;
    size += (data.length + 3) & ~3;
    return at;
  });
  const woff = new Uint8Array(size);
  const to = new DataView(woff.buffer);
  to.setUint32(0, 0x774f4646);
  to.setUint32(4, from.getUint32(0));
  to.setUint16(12, count);
  tables.forEach(({ tag, sum, length, data }, i) => {
    [tag, places[i], data.length, length, sum].forEach((value, k) => {
      to.setUint32(44 + i * 20 + k * 4, value);
    });
    woff.set(data, places[i]);
  });
  expect(tables.some(({ length, data }) => data.length < length)).toBe(true);
  const back = parse(await sfntOf(woff.buffer)) as unknown as OutlineFont;
  expect(back.charToGlyph(BEH).index).toBe(2);
  // A font file that isn't one is left as it is.
  expect(await sfntOf(sfnt.buffer)).toBe(sfnt.buffer);
});
