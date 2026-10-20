import type { Page } from '@playwright/test';

import { expect, test } from '../fixtures';
import {
  addLayer,
  box,
  call,
  colorsAt,
  exported,
  near,
  newCanvas,
  photoOf,
  start,
} from './agent';

/*
 * Font files a photo holds, as Photoshop and Illustrator use any font the
 * person has: an agent brings a TrueType file (made here, its letters solid
 * blocks), sets text in it, and the text draws in that file's letters,
 * becomes shapes and goes into an SVG as paths, read from the file itself.
 */

/** A TrueType font whose capitals are solid blocks 50–550 of a 600 advance. Its bytes. */
function blockFont(): Buffer {
  const { Font, Glyph, Path } = require('opentype.js');
  const block = (code: number) => {
    const path = new Path();
    path.moveTo(50, 0);
    path.lineTo(550, 0);
    path.lineTo(550, 700);
    path.lineTo(50, 700);
    path.close();
    return new Glyph({
      name: `u${code}`,
      unicode: code,
      advanceWidth: 600,
      path,
    });
  };
  const font = new Font({
    familyName: 'Block Face',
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
      ...Array.from({ length: 26 }, (_, i) => block(65 + i)),
    ],
  });
  return Buffer.from(font.toArrayBuffer());
}

/** A white canvas with the block font held; the font's value for text. */
async function withFont(page: Page) {
  await start(page);
  await newCanvas(page, 400, 200, '#ffffff', 'poster');
  const opened = await call(page, 'open_image', {
    name: 'Block Face.ttf',
    mimeType: 'font/ttf',
    data: blockFont().toString('base64'),
    photoId: null,
  });
  return opened.font as string;
}

const TEXT = {
  text: 'II',
  color: '#000000',
  position: 'free',
  placement: box(0.1, 0.2, 0.8, 0.6),
};

test('text set in a font file the photo holds draws in its letters', async ({
  page,
}) => {
  const font = await withFont(page);
  expect(font).toMatch(/^a:/);
  const photo = await photoOf(page);
  expect(photo.library).toMatchObject({
    fonts: [{ id: font.slice(2), family: 'Block Face', style: 'Regular' }],
  });

  await addLayer(page, 'layer:text', { ...TEXT, font });
  // A row through the letters: the file's solid blocks ink a good share of
  // it, where a device font's two narrow I's would ink little.
  const row = Array.from({ length: 80 }, (_, i): [number, number] => [
    (i + 0.5) / 80,
    0.45,
  ]);
  const colors = await colorsAt(page, row);
  const inked = colors.filter((color) => near(color, [0, 0, 0], 40)).length;
  expect(inked / colors.length).toBeGreaterThan(0.2);
  // Paper between the two blocks.
  expect(near(colors[40], [255, 255, 255], 40)).toBe(true);
});

test('text in a held font file becomes shapes and goes into an SVG as paths', async ({
  page,
}) => {
  const font = await withFont(page);
  const { stepId } = await addLayer(page, 'layer:text', { ...TEXT, font });
  const svg = (await exported(page, { format: 'svg' })).bytes.toString();
  expect(svg).toContain('<path');
  expect(svg).not.toContain('<image');

  expect(
    await call(page, 'layer', {
      photoId: null,
      id: stepId as string,
      action: 'to_path',
      name: null,
      with: null,
    }),
  ).toMatchObject({ changed: true, did: 'Convert text to shapes' });
});
