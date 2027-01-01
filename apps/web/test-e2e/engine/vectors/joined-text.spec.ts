import type { BrowserContext, Page } from '@playwright/test';

import { expect, test } from '../../fixtures';
import { addLayer, decode, exported, newCanvas, start } from '../agent';

/*
 * Arabic as it is written (docs/build/items/N-28.md): each letter in the
 * shape it has beside the others, from the right, the same in the picture
 * and as outlines in an SVG. The font is made in code: beh is a box 800
 * tall by itself, 600 where it starts a word, 400 within one, 200 at its
 * end, each 500 wide.
 */

const BEH = '\u0628';
const SIZE = [400, 200] as const;
const TALL = { alone: 800, init: 600, medi: 400, fina: 200 };

function joinedFont(): Buffer {
  const { Font, Glyph, Path } = require('opentype.js');
  const box = (name: string, tall: number, unicode?: number) => {
    const path = new Path();
    path.moveTo(0, 0);
    path.lineTo(500, 0);
    path.lineTo(500, tall);
    path.lineTo(0, tall);
    path.close();
    return new Glyph({ name, unicode, advanceWidth: 500, path });
  };
  const empty = (name: string, advanceWidth: number, unicode?: number) =>
    new Glyph({ name, unicode, advanceWidth, path: new Path() });
  const font = new Font({
    familyName: 'Joined',
    styleName: 'Regular',
    unitsPerEm: 1000,
    ascender: 800,
    descender: -200,
    glyphs: [
      empty('.notdef', 500),
      empty('space', 250, 32),
      empty('zwj', 0, 0x200d),
      box('beh', TALL.alone, BEH.codePointAt(0)),
      box('beh.init', TALL.init),
      box('beh.medi', TALL.medi),
      box('beh.fina', TALL.fina),
    ],
  });
  // In the order of their names, as the writer takes them.
  for (const [tag, by] of [
    ['fina', 6],
    ['init', 4],
    ['medi', 5],
  ]) {
    font.substitution.addSingle(tag, { sub: 3, by }, 'arab');
  }
  return Buffer.from(font.toArrayBuffer());
}

async function withJoinedFont(context: BrowserContext) {
  const body = joinedFont();
  const file = {
    contentType: 'font/ttf',
    headers: { 'Access-Control-Allow-Origin': '*' },
    body,
  };
  await context.route('https://fonts.gstatic.com/stub/**', (route) =>
    route.fulfill(file),
  );
  await context.route('https://cdn.jsdelivr.net/npm/@fontsource/**', (route) =>
    route.request().url().endsWith('.css')
      ? route.fulfill({
          ...file,
          contentType: 'text/css',
          body: `@font-face { font-family: 'Joined'; src: url(./files/joined.woff) format('woff'); }`,
        })
      : route.fulfill(file),
  );
}

/** How tall the black in each 50 px from the left of the line is, a tenth of its font's units; 0 for none. */
async function heights(page: Page, file: { bytes: Buffer; mimeType: string }) {
  const places = Array.from({ length: 8 }, (_, i) => i);
  const [width, height] = SIZE;
  const rows = Array.from(
    { length: height / 2 },
    (_, y) => (y * 2 + 1) / height,
  );
  const { pixels } = await decode(
    page,
    { base64: file.bytes.toString('base64'), mimeType: file.mimeType },
    places.flatMap((i) =>
      rows.map((y): [number, number] => [(i * 50 + 25) / width, y]),
    ),
  );
  return places.map(
    (i) =>
      pixels
        .slice(i * rows.length, (i + 1) * rows.length)
        .filter(([r]) => r < 128).length * 20,
  );
}

const BASE = {
  text: BEH.repeat(3),
  font: 'g:Gowun Dodum',
  weight: 400,
  size: 50,
  color: '#000000',
  position: 'free',
  fit: 'wrap',
  placement: { x: 0, y: 0, width: 1, height: 1, rotation: 0 },
};

test('its letters join from the right, where the color changes too, and outlines in an SVG and a PDF', async ({
  page,
}) => {
  await withJoinedFont(page.context());
  await start(page);
  for (const runs of [[], [{ start: 1, end: 2, color: '#000001' }]]) {
    await newCanvas(page, ...SIZE);
    await addLayer(page, 'layer:text', { ...BASE, runs });
    const drawn = await heights(page, await exported(page));
    expect(drawn).toEqual([0, 0, 0, 0, 0, TALL.fina, TALL.medi, TALL.init]);
    const svg = await exported(page, { format: 'svg' });
    expect(svg.bytes.toString()).not.toContain('<image');
    expect(await heights(page, svg)).toEqual(drawn);
    const pdf = await exported(page, { format: 'pdf' });
    expect(pdf.bytes.toString('latin1')).not.toContain('/Subtype /Image');
  }
});
