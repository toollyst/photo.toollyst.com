import type { Page } from '@playwright/test';

import { expect, stubVtracer, test } from '../fixtures';
import {
  addLayer,
  call,
  colorsAt,
  near,
  newCanvas,
  photoOf,
  start,
  textOf,
} from './agent';

/*
 * Image Trace (docs/local-models.md): the render worker traces the picture
 * with VTracer, downloaded once from jsDelivr (here from node_modules, the
 * same file), and the shapes come in as path layers on a layer of their
 * own. No screen offers it yet, so an agent does it through the same edit a
 * screen will call.
 */

/** A white canvas with a red box on a layer of its own; the box's ids. */
async function redBox(page: Page) {
  await newCanvas(page, 400, 300, '#ffffff', 'logo');
  return (await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff0000',
    placement: { x: 0.1, y: 0.1, width: 0.4, height: 0.4, rotation: 0 },
  })) as { stepId: string; layerId: string };
}

const fillsOf = (data: Record<string, unknown>) =>
  (data.paths as { fill: string }[]).map((path) => path.fill);

test('traces what shows into vector paths on a layer of its own, which draw it alone', async ({
  page,
}) => {
  const asked = await stubVtracer(page);
  await start(page);
  const box = await redBox(page);

  const made = await call(page, 'trace', {
    photoId: null,
    preset: 'logo',
    colors: 4,
    from: null,
  });
  expect(made).toMatchObject({
    changed: true,
    proposed: false,
    did: 'Image trace',
  });
  const fills = fillsOf(made);
  expect(fills.some((fill) => fill.startsWith('#f'))).toBe(true);
  expect(fills).toHaveLength(2);
  expect(asked.count).toBe(1);
  expect(textOf(await photoOf(page))).toContain('Image trace');

  // Without the box, the trace alone draws it.
  await call(page, 'remove', { photoId: null, id: box.layerId });
  const [inBox, blank] = await colorsAt(page, [
    [0.3, 0.3],
    [0.8, 0.8],
  ]);
  expect(near(inBox, [255, 0, 0], 24)).toBe(true);
  expect(near(blank, [255, 255, 255], 24)).toBe(true);
});

test('traces one layer alone, with the tracer it loaded once', async ({
  page,
}) => {
  const asked = await stubVtracer(page);
  await start(page);
  const box = await redBox(page);

  const first = await call(page, 'trace', {
    photoId: null,
    preset: 'photo',
    colors: null,
    from: null,
  });
  expect(first.changed).toBe(true);
  // The box alone: no white ground around it.
  const alone = await call(page, 'trace', {
    photoId: null,
    preset: 'logo',
    colors: null,
    from: box.stepId,
  });
  expect(alone.changed).toBe(true);
  expect(fillsOf(alone)).toHaveLength(1);
  expect(fillsOf(alone)[0]).toMatch(/^#f/);
  expect(asked.count).toBe(1);
});
