import type { Page } from '@playwright/test';

import {
  callTool,
  expect,
  outputPixels,
  stubVtracer,
  test,
  ui,
} from './fixtures';

/*
 * Image Trace (docs/local-models.md): the render worker traces the picture
 * with VTracer, downloaded once from jsDelivr (here from node_modules, the
 * same file), and the shapes come in as path layers on a layer of their
 * own. No screen offers it yet, so an agent does it through the same edit a
 * screen will call.
 */

const RED = [255, 0, 0];
const WHITE = [255, 255, 255];
const near = (pixel: number[], color: number[]) =>
  pixel.every((value, i) => Math.abs(value - color[i]) < 24);

/** A white canvas with a red box on a layer of its own; the box's ids. */
async function redBox(page: Page) {
  await callTool(page, 'new_canvas', {
    width: 400,
    height: 300,
    background: '#ffffff',
    name: 'logo',
  });
  await expect(ui(page).photoRows).toHaveCount(1);
  const box = await callTool(
    page,
    'add_layer',
    {
      photoId: null,
      toolId: 'layer:shape',
      values: {
        shape: 'rect',
        fill: '#ff0000',
        placement: { x: 0.1, y: 0.1, width: 0.4, height: 0.4, rotation: 0 },
      },
      layerId: null,
    },
    'auto',
  );
  return box.data as { stepId: string; layerId: string };
}

const fillsOf = (data: Record<string, unknown>) =>
  (data.paths as { fill: string }[]).map((path) => path.fill);

test('traces what shows into vector paths on a layer of its own, which draw it alone', async ({
  page,
}) => {
  await page.goto('/');
  const asked = await stubVtracer(page);
  const box = await redBox(page);

  const made = await callTool(
    page,
    'trace',
    { photoId: null, preset: 'logo', colors: 4, from: null },
    'auto',
  );
  expect(made.data).toMatchObject({
    changed: true,
    proposed: false,
    did: 'Image trace',
  });
  const fills = fillsOf(made.data);
  expect(fills.some((fill) => fill.startsWith('#f'))).toBe(true);
  expect(fills).toHaveLength(2);
  expect(asked.count).toBe(1);
  await expect(
    ui(page).stepsPanel.getByText('Image trace', { exact: true }),
  ).toBeVisible();

  // Without the box, the trace alone draws it.
  await callTool(page, 'remove', { photoId: null, id: box.layerId }, 'auto');
  await ui(page)
    .stepsPanel.getByRole('button', { name: /^Output/ })
    .click();
  const [inBox, blank] = await outputPixels(page, [
    [0.3, 0.3],
    [0.8, 0.8],
  ]);
  expect(near(inBox, RED)).toBe(true);
  expect(near(blank, WHITE)).toBe(true);
});

test('traces one layer alone, with the tracer it loaded once', async ({
  page,
}) => {
  await page.goto('/');
  const asked = await stubVtracer(page);
  const box = await redBox(page);

  const first = await callTool(
    page,
    'trace',
    { photoId: null, preset: 'photo', colors: null, from: null },
    'auto',
  );
  expect(first.data.changed).toBe(true);
  // The box alone: no white ground around it.
  const alone = await callTool(
    page,
    'trace',
    { photoId: null, preset: 'logo', colors: null, from: box.stepId },
    'auto',
  );
  expect(alone.data.changed).toBe(true);
  expect(fillsOf(alone.data)).toHaveLength(1);
  expect(fillsOf(alone.data)[0]).toMatch(/^#f/);
  expect(asked.count).toBe(1);
});
