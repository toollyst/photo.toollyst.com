import type { Page } from '@playwright/test';

import { expect, test } from '../../fixtures';
import {
  addLayer,
  type Color,
  decode,
  type Exported,
  exported,
  newCanvas,
  type Point,
  start,
} from '../agent';

/*
 * Illustrator's Dimension tool: a dimension layer measures a length (with
 * extension lines out to its line), an angle or a radius, and writes it.
 * Its words are outlines from its font's files (stood in for by
 * `outlineFonts`), so an SVG keeps the whole dimension as paths, drawn as
 * the canvas draws it.
 */

const red = ([r, g, b]: Color) => r > 200 && g < 80 && b < 80;
const blue = ([r, g, b]: Color) => b > 200 && r < 80 && g < 80;
const white = ([r, g, b]: Color) => r > 240 && g > 240 && b > 240;

/** RGB at `points` of a file. */
async function colorsOf(page: Page, file: Exported, points: Point[]) {
  const { pixels } = await decode(page, file, points);
  return pixels.map((pixel) => pixel.slice(0, 3) as Color);
}

/** A grid of points over a 0–1 rectangle. */
const grid = (x: number, y: number, w: number, h: number): Point[] =>
  Array.from({ length: 20 * 10 }, (_, i) => [
    x + ((i % 20) + 0.5) * (w / 20),
    y + (Math.floor(i / 20) + 0.5) * (h / 10),
  ]);

const STYLE = {
  color: '#ff0000',
  textColor: '#0000ff',
  lineWidth: 1,
};

test('a linear dimension draws its line, its extension lines and its words, the same in SVG', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 400, '#ffffff');
  await addLayer(page, 'layer:dimension', {
    ...STYLE,
    line: { x1: 0.25, y1: 0.6, x2: 0.75, y2: 0.6 },
    offset: 6,
  });
  // The dimension line 6% (24 px) above y 240; extension lines down to the points.
  const points: Point[] = [
    [0.5, 0.54],
    [0.25, 0.57],
    [0.75, 0.57],
    [0.5, 0.6],
  ];
  const words = grid(0.35, 0.44, 0.3, 0.09);
  const png = await exported(page);
  const svg = await exported(page, { format: 'svg' });
  const markup = svg.bytes.toString();
  expect(markup).toContain('<path');
  expect(markup).not.toContain('<image');
  for (const file of [png, svg]) {
    const [line, left, right, measured] = await colorsOf(page, file, points);
    expect(red(line)).toBe(true);
    expect(red(left)).toBe(true);
    expect(red(right)).toBe(true);
    expect(white(measured)).toBe(true);
    // Its words above the line, in their color.
    const inked = (await colorsOf(page, file, words)).filter(blue).length;
    expect(inked).toBeGreaterThan(4);
  }
});

test('an angular dimension draws its arc round where the edges meet', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 400, '#ffffff');
  await addLayer(page, 'layer:dimension', {
    ...STYLE,
    dimension: 'angular',
    line: { x1: 0.3, y1: 0.7, x2: 0.8, y2: 0.7 },
    arm: { x1: 0.3, y1: 0.7, x2: 0.3, y2: 0.2 },
    offset: 20,
  });
  // On the arc, 80 px from (120, 280), halfway round; inside it, paper.
  const [arc, inside] = await colorsOf(page, await exported(page), [
    [(120 + 80 * Math.SQRT1_2) / 400, (280 - 80 * Math.SQRT1_2) / 400],
    [(120 + 40 * Math.SQRT1_2) / 400, (280 - 40 * Math.SQRT1_2) / 400],
  ]);
  expect(red(arc)).toBe(true);
  expect(white(inside)).toBe(true);
});
