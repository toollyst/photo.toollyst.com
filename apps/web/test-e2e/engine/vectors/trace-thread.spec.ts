import type { Page } from '@playwright/test';

import { callTool, expect, photo, test } from '../../fixtures';
import {
  addLayer,
  call,
  exported,
  newCanvas,
  openImage,
  start,
} from '../agent';

/*
 * Image Trace runs in a trace worker of its own (RT-139): a large
 * photo takes a while, and the render worker, which computes every
 * photo, must not wait on it. Here the trace worker holds its thread on
 * purpose (`holdTrace`), as such a trace would, while a real trace goes
 * through it.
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

/** The next trace holds the trace worker's thread `ms`; resolves when it starts. */
const holdTrace = (page: Page, ms: number) =>
  page.evaluate(
    (held) =>
      (
        window as unknown as {
          __photoE2E: { holdTrace(ms: number): Promise<void> };
        }
      ).__photoE2E.holdTrace(held),
    ms,
  );

test('a trace that takes its time holds up no other photo', async ({
  page,
}) => {
  await start(page);
  const other = await openImage(page, photo('other.png'));
  const logo = await newCanvas(page, 400, 300, '#ffffff', 'logo');
  await addLayer(
    page,
    'layer:shape',
    {
      shape: 'rect',
      fill: '#ff0000',
      placement: { x: 0.1, y: 0.1, width: 0.4, height: 0.4, rotation: 0 },
    },
    null,
    logo,
  );

  const holding = holdTrace(page, 8000);
  let traced = false;
  const trace = callTool(
    page,
    'trace',
    {
      photoId: logo,
      preset: 'logo',
      colors: null,
      detail: null,
      speck: null,
      from: null,
    },
    'auto',
  ).then((result) => {
    traced = true;
    return result;
  });
  // The trace worker holds the picture it was handed.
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
  // ...before the trace is done.
  expect(traced).toBe(false);
  expect(stall).toBeLessThan(1500);

  // And the trace finishes, its shapes on a layer of their own.
  const result = await trace;
  expect(result.isError, result.text).toBeFalsy();
  expect(result.data).toMatchObject({ changed: true, did: 'Image trace' });
});
