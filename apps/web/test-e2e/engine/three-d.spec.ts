import type { Page } from '@playwright/test';

import { expect, test } from '../fixtures';
import {
  addLayer,
  box,
  type Color,
  decode,
  type Exported,
  exported,
  newCanvas,
  type Point,
  setValues,
  start,
} from './agent';

/*
 * Illustrator's 3D and Materials, as an agent sets it (set_values with the
 * threeD values): a red square extruded and turned shows its front and a
 * darker side; the canvas and the SVG draw the same faces, as vectors.
 */

/** RGB at `points` of a file. */
async function colorsOf(page: Page, file: Exported, points: Point[]) {
  const { pixels } = await decode(page, file, points);
  return pixels.map((pixel) => pixel.slice(0, 3) as Color);
}

const reddish = ([r, g, b]: Color) => r > g + 30 && r > b + 30;

/** Points across the middle row, left to right. */
const ROW: Point[] = Array.from({ length: 41 }, (_, i) => [
  0.1 + i * 0.02,
  0.5,
]);

test('an extruded, turned square shows a lit front and a darker side, the same in SVG', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 400);
  const { stepId } = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff0000',
    placement: box(0.3, 0.3, 0.4, 0.4),
  });
  await setValues(page, String(stepId), {
    threeD: 'extrude',
    threeDDepth: 25,
    threeDRotateX: 0,
    threeDRotateY: 50,
    threeDRotateZ: 0,
    threeDLightAngle: -90,
    threeDLightHeight: 20,
    threeDAmbient: 20,
    threeDHighlight: 0,
  });
  const png = await exported(page);
  const svg = await exported(page, { format: 'svg' });
  const canvas = await colorsOf(page, png, ROW);
  const drawn = canvas.filter(reddish);
  // Its front and a side, lit differently.
  const reds = drawn.map(([r]) => r);
  expect(Math.max(...reds) - Math.min(...reds)).toBeGreaterThan(40);
  // The SVG draws the same faces, as paths, no picture.
  const markup = svg.bytes.toString('utf8');
  expect(markup.match(/<path/g)?.length ?? 0).toBeGreaterThanOrEqual(3);
  expect(markup).not.toContain('<image');
  const inSvg = await colorsOf(page, svg, ROW);
  for (const [i, color] of canvas.entries()) {
    expect(
      Math.max(...color.map((c, k) => Math.abs(c - inSvg[i][k]))),
      `${ROW[i]}: ${color} / ${inSvg[i]}`,
    ).toBeLessThan(40);
  }

  // Revolved around its left edge: wider than the square was.
  await setValues(page, String(stepId), {
    threeD: 'revolve',
    threeDRotateY: 0,
    threeDRotateX: -20,
  });
  const ring = (await colorsOf(page, await exported(page), ROW)).filter(
    reddish,
  );
  expect(ring.length).toBeGreaterThan(drawn.length);
});
