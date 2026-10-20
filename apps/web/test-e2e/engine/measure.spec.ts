import type { Page } from '@playwright/test';

import { expect, test } from '../fixtures';
import { addLayer, box, call, newCanvas, start } from './agent';

/*
 * Measuring as an agent does it (measure, count, straighten): the Ruler's
 * line and a selection's measurements on the real picture (its mask drawn
 * by the worker, the gray values under it), the Count tool's marks kept
 * with the photo, and the canvas straightened along a line.
 */

const SELECT = {
  photoId: null,
  tolerance: null,
  contiguous: null,
  layerId: null,
  range: null,
  colors: null,
  strokes: null,
  channel: null,
  mask: null,
  people: null,
  how: 'replace',
};

type Measured = {
  area: number;
  perimeter: number;
  circularity: number;
  bounds: { x: number; y: number; width: number; height: number };
  gray: { mean: number; median: number };
};

/** The selection's measurements. */
const measured = async (page: Page) =>
  (
    await call(
      page,
      'measure',
      { photoId: null, line: null, selection: true },
      'ask',
    )
  ).selection as Measured;

test('measures a line and a selection, counts, straightens', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 200, '#ffffff');
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff0000',
    placement: box(0.25, 0.25, 0.25, 0.5),
  });

  const ruler = await call(
    page,
    'measure',
    {
      photoId: null,
      line: { from: { x: 0, y: 1 }, to: { x: 0.75, y: 0 } },
      selection: null,
    },
    'ask',
  );
  expect(ruler.line).toEqual({
    dx: 300,
    dy: -200,
    length: 360.56,
    angle: 33.69,
    unit: 'px',
  });

  // The red square selected by a marquee: 100 × 100, red's gray inside.
  await call(page, 'select_area', {
    ...SELECT,
    kind: 'rect',
    xy: [0.25, 0.25, 0.25, 0.5],
  });
  const square = await measured(page);
  expect(square.area).toBeCloseTo(10_000, -2);
  expect(square.perimeter).toBeGreaterThan(395);
  expect(square.perimeter).toBeLessThan(401);
  expect(square.bounds).toEqual({ x: 100, y: 50, width: 100, height: 100 });
  expect(square.gray.mean).toBeCloseTo(77, 0);
  expect(square.gray.median).toBe(77);

  // An ellipse is nearly round.
  await call(page, 'select_area', {
    ...SELECT,
    kind: 'ellipse',
    xy: [0.5, 0, 0.5, 1],
  });
  const disc = await measured(page);
  expect(disc.area).toBeGreaterThan(Math.PI * 100 * 100 * 0.98);
  expect(disc.circularity).toBeGreaterThan(0.95);
  expect(disc.gray.mean).toBe(255);

  const counted = await call(page, 'count', {
    photoId: null,
    action: 'add',
    group: null,
    points: [
      { x: 150, y: 100 },
      { x: 300, y: 100 },
    ],
    number: null,
    name: null,
    color: null,
    visible: null,
    marker: null,
    label: null,
    remove: null,
  });
  expect(counted.numbers).toEqual([1, 2]);

  const turned = await call(page, 'straighten', {
    photoId: null,
    from: { x: 0, y: 0.55 },
    to: { x: 1, y: 0.45 },
  });
  // 20 px over 400: 2.86° clockwise.
  expect(turned.turned).toBeCloseTo(2.86, 1);
  const photo = await call(
    page,
    'get_photo',
    { photoId: null, detail: 'layers' },
    'ask',
  );
  expect(JSON.stringify(photo)).toContain('"angle":2.86');
});
