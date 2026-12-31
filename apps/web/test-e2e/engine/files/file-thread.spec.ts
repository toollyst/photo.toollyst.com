import type { Page } from '@playwright/test';

import { callTool, expect, photo, test } from '../../fixtures';
import {
  addLayer,
  call,
  exported,
  newCanvas,
  openImage,
  photoOf,
  start,
} from '../agent';

/*
 * The pixels the app keeps are written as float TIFFs by file workers of
 * their own (RT-140): Deflate takes seconds for a large picture, and the
 * render worker, which computes every photo, must not wait on it. Here the
 * file workers hold their thread on purpose (`holdFiles`), as a slow
 * Deflate would, while a real bake goes through them.
 */

/** The longest the window went without running a timer, in ms, while `during` ran. */
async function longestStall(page: Page, during: () => Promise<unknown>) {
  await page.evaluate(() => {
    const watch = { last: performance.now(), most: 0, timer: 0 };
    watch.timer = window.setInterval(() => {
      const now = performance.now();
      watch.most = Math.max(watch.most, now - watch.last);
      watch.last = now;
    }, 20);
    (window as unknown as { __stall: typeof watch }).__stall = watch;
  });
  await during();
  return page.evaluate(() => {
    const watch = (
      window as unknown as { __stall: { most: number; timer: number } }
    ).__stall;
    clearInterval(watch.timer);
    return watch.most;
  });
}

/** The file workers' next band holds their thread `ms`; resolves when one starts. */
const holdFiles = (page: Page, ms: number) =>
  page.evaluate(
    (held) =>
      (
        window as unknown as {
          __photoE2E: { holdFiles(ms: number): Promise<void> };
        }
      ).__photoE2E.holdFiles(held),
    ms,
  );

test('writing a large bake’s file holds up no other photo', async ({
  page,
}) => {
  await start(page);
  const other = await openImage(page, photo('other.png'));
  // Large enough for bands across several file workers.
  const big = await newCanvas(page, 3000, 2000, '#ffffff', 'big');
  const shape = await addLayer(
    page,
    'layer:shape',
    {
      shape: 'ellipse',
      fill: '#0000ff',
      placement: { x: 0.1, y: 0.1, width: 0.8, height: 0.8, rotation: 0 },
    },
    null,
    big,
  );

  const holding = holdFiles(page, 8000);
  // Rasterized: drawn into pixels, written as the layer's file.
  let baked = false;
  const bake = callTool(
    page,
    'layer',
    {
      photoId: big,
      id: shape.layerId,
      action: 'rasterize',
      name: null,
      with: null,
    },
    'auto',
  ).then((result) => {
    baked = true;
    return result;
  });
  // A file worker holds the band it was handed.
  await holding;

  let saved = '';
  const stall = await longestStall(page, async () => {
    // Meanwhile the other photo is edited and saved...
    await call(page, 'add_layer', {
      photoId: other,
      toolId: 'layer:filter',
      values: { look: 'bw' },
      layerId: null,
    });
    saved = (await exported(page, { photoId: other })).mimeType;
  });
  expect(saved).toBe('image/png');
  // ...before the bake's file is written.
  expect(baked).toBe(false);
  expect(stall).toBeLessThan(1500);

  // And the bake finishes, a Pixels layer.
  const result = await bake;
  expect(result.isError, result.text).toBeFalsy();
  const layers = (await photoOf(page, big, 'layers')).layers;
  expect(JSON.stringify(layers)).toContain('layer:bitmap');
});

test('a selection’s mask is written off the render worker too', async ({
  page,
}) => {
  await start(page);
  const other = await openImage(page, photo('other.png'));
  const big = await newCanvas(page, 3000, 2000, '#ffffff', 'big');
  const shape = await addLayer(
    page,
    'layer:shape',
    {
      shape: 'rect',
      fill: '#0000ff',
      placement: { x: 0.5, y: 0.5, width: 0.8, height: 0.8, rotation: 0 },
    },
    null,
    big,
  );
  await call(page, 'select_area', {
    photoId: big,
    how: 'replace',
    // By color: no outline holds it, so its mask is pixels, a file (one
    // rectangle or ellipse would mask as itself and write none).
    kind: 'color',
    xy: [0.75, 0.75],
    tolerance: null,
    contiguous: null,
    layerId: null,
    range: null,
    colors: null,
    strokes: null,
    channel: null,
    mask: null,
    people: null,
  });

  const holding = holdFiles(page, 8000);
  // The selection drawn as a mask, written as one sample a pixel.
  let masked = false;
  const mask = callTool(
    page,
    'selection',
    {
      photoId: big,
      action: 'mask',
      ids: [shape.stepId],
      amount: null,
      color: null,
      refine: null,
    },
    'auto',
  ).then((result) => {
    masked = true;
    return result;
  });
  await holding;

  await call(page, 'add_layer', {
    photoId: other,
    toolId: 'layer:filter',
    values: { look: 'bw' },
    layerId: null,
  });
  const file = await exported(page, { photoId: other });
  expect(file.mimeType).toBe('image/png');
  expect(masked).toBe(false);

  const result = await mask;
  expect(result.isError, result.text).toBeFalsy();
  expect(result.data).toMatchObject({ did: 'Mask from selection' });
});
