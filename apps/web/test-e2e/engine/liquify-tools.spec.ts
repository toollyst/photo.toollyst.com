import type { Page } from '@playwright/test';

import { expect, test } from '../fixtures';
import {
  addLayer,
  box,
  call,
  colorsAt,
  near,
  newCanvas,
  photoOf,
  start,
} from './agent';

/*
 * Illustrator's Liquify tools as an agent uses them: a brush dragged over a
 * square shape bloats its side out and warps its top up, the square made a
 * path that keeps its fill.
 */

const WHITE = [255, 255, 255];
const RED = [255, 0, 0];

const liquify = (
  page: Page,
  tool: string,
  points: number[],
  more: Record<string, unknown> = {},
) =>
  call(page, 'paint', {
    photoId: null,
    stepId: null,
    layerId: null,
    brush: null,
    vector: null,
    lines: null,
    liquify: { tool, intensity: 100, ...more },
    strokes: [{ points, size: 16, erase: null, pressure: null, color: null }],
  });

test('a square bloated on its side and warped at its top is a path that moved', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 400, '#ffffff');
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff0000',
    placement: box(0.3, 0.3, 0.4, 0.4),
  });
  // A press inside by the right side: it bulges out past x 0.7.
  const bloated = await liquify(page, 'bloat', [0.68, 0.5]);
  expect(bloated.stepIds).toHaveLength(1);
  // A drag up from the top: it follows up past y 0.3.
  await liquify(page, 'warp', [0.5, 0.3, 0.5, 0.15]);
  const [bulge, corner, pulled, beside] = await colorsAt(page, [
    [0.72, 0.5],
    [0.72, 0.31],
    [0.5, 0.25],
    [0.15, 0.25],
  ]);
  expect(near(bulge, RED, 12), `${bulge}`).toBe(true);
  expect(near(corner, WHITE, 12), `${corner}`).toBe(true);
  expect(near(pulled, RED, 12), `${pulled}`).toBe(true);
  expect(near(beside, WHITE, 12), `${beside}`).toBe(true);
  const read = JSON.stringify(await photoOf(page, null, 'layers'));
  expect(read).toContain('layer:path');
  expect(read).not.toContain('layer:shape');
});

test('a brush that reaches nothing leaves it and says so', async ({ page }) => {
  await start(page);
  await newCanvas(page, 400, 400, '#ffffff');
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff0000',
    placement: box(0.3, 0.3, 0.4, 0.4),
  });
  const missed = await liquify(page, 'twirl', [0.05, 0.95]);
  expect(missed.changed).toBe(false);
  expect(String(missed.note)).toContain('reaches no shape');
});
