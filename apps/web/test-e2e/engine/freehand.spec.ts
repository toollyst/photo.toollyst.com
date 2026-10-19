import type { Page } from '@playwright/test';

import { expect, stubPaper, test } from '../fixtures';
import { call, colorsAt, near, newCanvas, photoOf, start } from './agent';

/*
 * Illustrator's freehand tools as an agent draws with them: the Pencil,
 * the Blob Brush and the Eraser on shapes, all as paths. paper.js is
 * served from node_modules (`stubPaper`).
 */

const line = (from: [number, number], to: [number, number], count = 30) =>
  Array.from({ length: count }, (_, i) => [
    from[0] + ((to[0] - from[0]) * i) / (count - 1),
    from[1] + ((to[1] - from[1]) * i) / (count - 1),
  ]).flat();

const draw = (
  page: Page,
  vector: 'pencil' | 'blob' | 'erase',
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
