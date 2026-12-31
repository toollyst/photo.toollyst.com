import { variableFontFile } from '@photo/engine/testing';
import type { Page } from '@playwright/test';

import { expect, test } from '../../fixtures';
import {
  addLayer,
  box,
  call,
  colorsAt,
  exported,
  near,
  newCanvas,
  setValues,
  start,
} from '../agent';

/*
 * Variable fonts, as Photoshop's and Illustrator's sliders set them: an
 * agent brings a variable TrueType file (made in code: one axis, Weight,
 * that widens its "I" from a thin bar toward its whole advance), reads its
 * axes, sets the text's weight and the letters draw heavier, from the
 * file's own variations; an SVG gets them as paths.
 */

/** A white canvas with the variable font held; the font's value for text. */
async function withFont(page: Page) {
  await start(page);
  await newCanvas(page, 400, 200, '#ffffff', 'poster');
  const opened = await call(page, 'open_image', {
    name: 'Stand In Variable.ttf',
    mimeType: 'font/ttf',
    data: Buffer.from(variableFontFile()).toString('base64'),
    photoId: null,
  });
  return opened.font as string;
}

/** The share of a row through the letters that is inked. */
async function inked(page: Page) {
  const row = Array.from({ length: 120 }, (_, i): [number, number] => [
    (i + 0.5) / 120,
    0.5,
  ]);
  const colors = await colorsAt(page, row);
  return (
    colors.filter((color) => near(color, [0, 0, 0], 60)).length / colors.length
  );
}

test('a variable font’s axes read, set on text, draw its letters heavier', async ({
  page,
}) => {
  const font = await withFont(page);
  expect(await call(page, 'font_axes', { font })).toEqual({
    font,
    axes: [{ tag: 'wght', name: 'Weight', min: 100, default: 400, max: 900 }],
    instances: [
      { name: 'Light', variations: '"wght" 300' },
      { name: 'Bold', variations: '"wght" 700' },
    ],
  });

  const { stepId } = await addLayer(page, 'layer:text', {
    text: 'III',
    font,
    // The default instance: a browser sets a variable font's weight on its axis.
    weight: 400,
    color: '#000000',
    position: 'free',
    placement: box(0.1, 0.2, 0.8, 0.6),
  });
  const thin = await inked(page);
  expect(thin).toBeGreaterThan(0.03);

  await setValues(page, stepId as string, { variations: '"wght" 900' });
  const heavy = await inked(page);
  // Each bar from 100 to 500 units of its 600: about five times the ink.
  expect(heavy).toBeGreaterThan(thin * 3);

  // An SVG has the heavy letters as paths.
  const svg = (await exported(page, { format: 'svg' })).bytes.toString();
  expect(svg).toContain('<path');
  expect(svg).not.toContain('<image');
});
