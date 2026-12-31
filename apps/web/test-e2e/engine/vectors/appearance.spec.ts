import type { Page } from '@playwright/test';

import { expect, test } from '../../fixtures';
import {
  addLayer,
  box,
  type Color,
  decode,
  type Exported,
  exported,
  near,
  newCanvas,
  type Point,
  photoOf,
  setValues,
  start,
  textOf,
  undo,
} from '../agent';

/*
 * Illustrator's Appearance, as an agent sets it (set_values with
 * `appearance`): more fills and strokes on a shape or text, over its own or
 * behind them, each with its own paint, opacity, blend mode and move. The
 * canvas, SVG and the vector PDF draw the same stack.
 */

const red = ([r, g, b]: Color) => r > 200 && g < 60 && b < 60;
const green = ([r, g, b]: Color) => g > 150 && r < 90 && b < 90;
const blue = ([r, g, b]: Color) => r < 60 && g < 60 && b > 200;
const white = ([r, g, b]: Color) => r > 230 && g > 230 && b > 230;

/** A white 400 × 400 canvas and a green square from 100 to 300 px; its step id. */
async function square(page: Page, values: Record<string, unknown> = {}) {
  await start(page);
  await newCanvas(page, 400, 400);
  const data = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#00ff00',
    placement: box(0.25, 0.25, 0.5, 0.5),
    ...values,
  });
  return data.stepId as string;
}

/** RGB at `points` of a file. */
async function colorsOf(page: Page, file: Exported, points: Point[]) {
  const { pixels } = await decode(page, file, points);
  return pixels.map((pixel) => pixel.slice(0, 3));
}

/** The finished picture's, the SVG's and its markup, at `points`. */
async function everyWay(page: Page, points: Point[]) {
  const png = await exported(page);
  const svg = await exported(page, { format: 'svg' });
  return {
    canvas: await colorsOf(page, png, points),
    svg: await colorsOf(page, svg, points),
    markup: svg.bytes.toString('utf8'),
  };
}

const pdfOf = async (page: Page) =>
  (await exported(page, { format: 'pdf' })).bytes.toString('latin1');

test('a stroke outside and a fill moved behind, the same on the canvas and in SVG', async ({
  page,
}) => {
  const id = await square(page);
  await setValues(page, id, {
    appearance: [
      // 20 px outside the edge.
      { type: 'stroke', color: '#0000ff', width: 5, align: 'outside' },
      // A red copy behind, 40 px down and right: a hard shadow.
      { type: 'fill', color: '#ff0000', behind: true, x: 10, y: 10 },
    ],
  });
  const POINTS: Point[] = [
    // 4 px outside the left edge: the stroke.
    [0.24, 0.5],
    // The middle: the square's own fill, over the shadow.
    [0.5, 0.5],
    // 28 px below the square, past the stroke: the shadow.
    [0.5, 0.82],
    // Above the square, past the stroke: nothing.
    [0.5, 0.18],
  ];
  const { canvas, svg, markup } = await everyWay(page, POINTS);
  for (const colors of [canvas, svg]) {
    expect(blue(colors[0])).toBe(true);
    expect(green(colors[1])).toBe(true);
    expect(red(colors[2])).toBe(true);
    expect(white(colors[3])).toBe(true);
  }
  expect(markup).toContain('translate(40 40)');
  expect(await pdfOf(page)).toContain('1 0 0 1 40 40 cm');

  // Hidden, it is kept but not drawn; one undo brings it back.
  await setValues(page, id, {
    appearance: [
      { type: 'stroke', color: '#0000ff', width: 5, align: 'outside' },
      {
        type: 'fill',
        color: '#ff0000',
        behind: true,
        x: 10,
        y: 10,
        hidden: true,
      },
    ],
  });
  const [, , hidden] = (await everyWay(page, POINTS)).canvas;
  expect(white(hidden)).toBe(true);
  await undo(page);
  const [, , back] = (await everyWay(page, POINTS)).canvas;
  expect(red(back)).toBe(true);
});

test('an entry’s opacity and blend mode mix with what the object draws under it', async ({
  page,
}) => {
  const id = await square(page, { fill: '#ffff00' });
  await setValues(page, id, {
    appearance: [{ type: 'fill', color: '#00ffff', blend: 'multiply' }],
  });
  const MIDDLE: Point[] = [[0.5, 0.5]];
  // Yellow times cyan is green.
  const multiplied = await everyWay(page, MIDDLE);
  expect(near(multiplied.canvas[0], [0, 255, 0], 4)).toBe(true);
  expect(near(multiplied.svg[0], [0, 255, 0], 4)).toBe(true);
  expect(multiplied.markup).toContain('mix-blend-mode:multiply');
  expect(await pdfOf(page)).toContain('/BM /Multiply');

  await setValues(page, id, {
    fill: '#ffffff',
    appearance: [{ type: 'fill', color: '#ff0000', opacity: 50 }],
  });
  const half = await everyWay(page, MIDDLE);
  expect(near(half.canvas[0], [255, 128, 128], 6)).toBe(true);
  expect(near(half.svg[0], [255, 128, 128], 6)).toBe(true);
});

test('a stroke painted with a gradient across the shape', async ({ page }) => {
  const id = await square(page, { fill: 'transparent' });
  await setValues(page, id, {
    appearance: [
      {
        type: 'stroke',
        paint: 'linear',
        angle: 0,
        color: '#ff0000',
        end: '#0000ff',
        width: 4,
      },
    ],
  });
  // On the left edge and on the right edge.
  const EDGES: Point[] = [
    [0.25, 0.5],
    [0.75, 0.5],
  ];
  const { canvas, svg, markup } = await everyWay(page, EDGES);
  for (const colors of [canvas, svg]) {
    expect(colors[0][0]).toBeGreaterThan(colors[0][2] + 100);
    expect(colors[1][2]).toBeGreaterThan(colors[1][0] + 100);
  }
  expect(markup).toContain('stroke="url(#');
  // The PDF paints it through a mask of the stroke.
  expect(await pdfOf(page)).toContain('/S /Alpha');
});

test('an entry’s own effect changes it alone: a fill grown behind the square', async ({
  page,
}) => {
  const id = await square(page);
  await setValues(page, id, {
    appearance: [
      // 10% of 400 px out all round, behind: a red border 40 px wide.
      {
        type: 'fill',
        color: '#ff0000',
        behind: true,
        effects: [{ type: 'offset', amount: 10 }],
      },
    ],
  });
  const POINTS: Point[] = [
    [0.2, 0.5],
    [0.1, 0.5],
    [0.27, 0.5],
  ];
  const { canvas, svg } = await everyWay(page, POINTS);
  for (const [grown, past, own] of [canvas, svg]) {
    expect(red(grown), `${grown}`).toBe(true);
    expect(white(past), `${past}`).toBe(true);
    expect(green(own), `${own}`).toBe(true);
  }
  expect(textOf(await photoOf(page, null, id))).toContain('offset');
});

test('text takes more outlines too, behind its letters', async ({ page }) => {
  await start(page);
  await newCanvas(page, 400, 300, '#000000');
  const text = await addLayer(page, 'layer:text', {
    text: 'HELLO',
    color: '#ffffff',
    size: 12,
  });
  const reddish = async () => {
    const file = await exported(page);
    return page.evaluate(
      async ({ data }) => {
        const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
        const bitmap = await createImageBitmap(new Blob([bytes]));
        const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
        const context = canvas.getContext('2d');
        if (!context) throw new Error('no canvas');
        context.drawImage(bitmap, 0, 0);
        const pixels = context.getImageData(
          0,
          0,
          bitmap.width,
          bitmap.height,
        ).data;
        let count = 0;
        for (let i = 0; i < pixels.length; i += 4) {
          if (pixels[i] > 150 && pixels[i + 1] < 80) count++;
        }
        return count;
      },
      { data: file.base64 },
    );
  };
  expect(await reddish()).toBe(0);
  // 20% of the font size, under the white letters.
  await setValues(page, text.stepId as string, {
    appearance: [{ type: 'stroke', color: '#ff0000', width: 20, behind: true }],
  });
  expect(await reddish()).toBeGreaterThan(200);
  expect(textOf((await photoOf(page, null, 'layers')).layers)).toContain(
    'appearance',
  );
});
