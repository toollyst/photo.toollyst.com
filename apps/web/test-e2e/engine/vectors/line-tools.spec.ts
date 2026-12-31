import type { Page } from '@playwright/test';

import { expect, test } from '../../fixtures';
import { call, colorsAt, near, newCanvas, photoOf, start } from '../agent';

/*
 * Illustrator's line tools as an agent draws with them: an arc, a spiral,
 * a rectangular and a polar grid, each a path layer drawn from a stroke's
 * first and last points.
 */

const draw = (
  page: Page,
  vector: 'arc' | 'spiral' | 'grid' | 'polar_grid',
  points: number[],
  lines: Record<string, unknown> | null = null,
  color: string | null = null,
) =>
  call(page, 'paint', {
    photoId: null,
    stepId: null,
    layerId: null,
    brush: null,
    vector,
    lines,
    strokes: [{ points, size: 1, erase: null, pressure: null, color }],
  });

const WHITE = [255, 255, 255];
const dark = (color: number[]) => Math.max(...color) < 90;

test('a grid, a closed arc, a spiral and a polar grid are drawn as paths', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 400, '#ffffff');
  // A grid over the top left quarter: one line across, one down.
  await draw(page, 'grid', [0.05, 0.05, 0.45, 0.45], {
    rows: 1,
    columns: 1,
  });
  // A slice filled red at the bottom right: a quarter circle round
  // (0.55, 0.95), from (0.55, 0.55) to (0.95, 0.95).
  const arc = await draw(
    page,
    'arc',
    [0.55, 0.55, 0.95, 0.95],
    { closed: true, fill: '#ff0000' },
    '#ff0000',
  );
  expect(arc.stepId).toEqual(expect.any(String));
  const [across, down, inCell, inSlice, pastSlice] = await colorsAt(page, [
    [0.15, 0.25],
    [0.25, 0.15],
    [0.15, 0.15],
    [0.62, 0.88],
    [0.93, 0.57],
  ]);
  expect(dark(across), `${across}`).toBe(true);
  expect(dark(down), `${down}`).toBe(true);
  expect(near(inCell, WHITE)).toBe(true);
  expect(near(inSlice, [255, 0, 0]), `${inSlice}`).toBe(true);
  expect(near(pastSlice, WHITE), `${pastSlice}`).toBe(true);

  await draw(page, 'spiral', [0.75, 0.25, 0.95, 0.25], { segments: 8 });
  await draw(page, 'polar_grid', [0.05, 0.55, 0.45, 0.95], {
    rings: 1,
    spokes: 4,
  });
  // The polar grid's spoke to the right, and its ring half way out.
  const [spoke, ring] = await colorsAt(page, [
    [0.4, 0.75],
    [0.3207, 0.6793],
  ]);
  expect(dark(spoke), `${spoke}`).toBe(true);
  expect(dark(ring), `${ring}`).toBe(true);
  // Each on the layer chosen then: the first one's, named for it.
  const read = JSON.stringify(await photoOf(page, null, 'layers'));
  expect(read).toContain('"name":"Rectangular grid"');
  expect(read.match(/layer:path/g)?.length).toBe(4);
});
