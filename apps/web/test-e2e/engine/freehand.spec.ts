import type { Page } from '@playwright/test';

import { expect, stubPaper, test } from '../fixtures';
import { call, colorsAt, near, newCanvas, photoOf, start } from './agent';

/*
 * Illustrator's freehand tools as an agent draws with them: the Pencil,
 * the Shaper, the Blob Brush and the Eraser on shapes, all as paths or
 * shapes. paper.js is served from node_modules (`stubPaper`).
 */

const line = (from: [number, number], to: [number, number], count = 30) =>
  Array.from({ length: count }, (_, i) => [
    from[0] + ((to[0] - from[0]) * i) / (count - 1),
    from[1] + ((to[1] - from[1]) * i) / (count - 1),
  ]).flat();

const draw = (
  page: Page,
  vector: 'pencil' | 'shaper' | 'blob' | 'erase',
  strokes: { points: number[]; size: number; color?: string }[],
) =>
  call(page, 'paint', {
    photoId: null,
    stepId: null,
    layerId: null,
    brush: null,
    vector,
    strokes: strokes.map((stroke) => ({
      erase: null,
      pressure: null,
      color: null,
      ...stroke,
    })),
  });

const RED = [255, 0, 0];
const WHITE = [255, 255, 255];

test('blobs join into one red shape; the eraser cuts it; a pencil line draws', async ({
  page,
}) => {
  await stubPaper(page);
  await start(page);
  await newCanvas(page, 400, 200, '#ffffff');
  await draw(page, 'blob', [
    { points: line([0.1, 0.5], [0.9, 0.5]), size: 10, color: '#ff0000' },
    { points: line([0.5, 0.1], [0.5, 0.9]), size: 10, color: '#ff0000' },
  ]);
  const paths = () =>
    photoOf(page, null, 'layers').then((photo) =>
      JSON.stringify(photo).match(/layer:path/g),
    );
  expect(await paths()).toHaveLength(1);
  const [across, down, empty] = await colorsAt(page, [
    [0.2, 0.5],
    [0.5, 0.2],
    [0.2, 0.2],
  ]);
  expect(near(across, RED, 4), `${across}`).toBe(true);
  expect(near(down, RED, 4), `${down}`).toBe(true);
  expect(near(empty, WHITE, 4), `${empty}`).toBe(true);

  // A cut through the horizontal bar.
  await draw(page, 'erase', [
    { points: line([0.3, 0.2], [0.3, 0.8]), size: 10 },
  ]);
  const [cut, kept] = await colorsAt(page, [
    [0.3, 0.5],
    [0.2, 0.5],
  ]);
  expect(near(cut, WHITE, 4), `${cut}`).toBe(true);
  expect(near(kept, RED, 4), `${kept}`).toBe(true);

  // A pencil line across the top, thick enough to read.
  await draw(page, 'pencil', [
    { points: line([0.1, 0.15], [0.9, 0.15]), size: 4, color: '#0000ff' },
  ]);
  const [blue] = await colorsAt(page, [[0.7, 0.15]]);
  expect(near(blue, [0, 0, 255], 8), `${blue}`).toBe(true);
});

test('the shaper makes a rough circle a circle and a rough box a box, true', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 200, '#ffffff');
  // A circle 120 px across, drawn by a wobbling hand, ending where it began.
  const circle = Array.from({ length: 60 }, (_, i) => {
    const a = (i / 59) * Math.PI * 2;
    const r = 60 + (i % 3) - 1;
    return [0.5 + (Math.cos(a) * r) / 400, 0.5 + (Math.sin(a) * r) / 200];
  }).flat();
  await draw(page, 'shaper', [{ points: circle, size: 3, color: '#0000ff' }]);
  const layers = await photoOf(page, null, 'layers');
  expect(JSON.stringify(layers)).toContain('"ellipse"');
  // The ring true round its middle: blue on it, white within and without.
  const [top, right, middle, corner] = await colorsAt(page, [
    [0.5, 0.2],
    [0.65, 0.5],
    [0.5, 0.5],
    [0.05, 0.05],
  ]);
  expect(near(top, [0, 0, 255], 40), `${top}`).toBe(true);
  expect(near(right, [0, 0, 255], 40), `${right}`).toBe(true);
  expect(near(middle, WHITE, 4), `${middle}`).toBe(true);
  expect(near(corner, WHITE, 4), `${corner}`).toBe(true);

  // A box drawn by hand round the left: a rectangle, level.
  const box = [
    [0.05, 0.1],
    [0.3, 0.12],
    [0.3, 0.9],
    [0.06, 0.88],
    [0.05, 0.1],
  ];
  const rough = box
    .slice(1)
    .flatMap((to, i) =>
      line(box[i] as [number, number], to as [number, number], 15),
    );
  await draw(page, 'shaper', [{ points: rough, size: 3, color: '#ff0000' }]);
  const now = JSON.stringify(await photoOf(page, null, 'layers'));
  // A rectangle is a shape's default: its summary says it.
  expect(now).toContain('"summary":"Rectangle"');
  expect(now.match(/layer:shape/g)).toHaveLength(2);
});
