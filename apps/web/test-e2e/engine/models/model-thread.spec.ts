import type { Page } from '@playwright/test';

import {
  expect,
  HELD_RUN,
  makePng,
  photo,
  stubCutoutModel,
  stubFaceModel,
  test,
} from '../../fixtures';
import { addLayer, call, exported, openImage, start } from '../agent';

/*
 * Models run in a worker of their own. A model holds the thread it runs on
 * (ONNX Runtime on the CPU, MediaPipe always) for as long as it takes; the
 * stand-ins here hold theirs on purpose (`hold`), and the window and the
 * other photos must not wait on it.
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

test('a model that takes its time holds up no other photo', async ({
  page,
}) => {
  await stubCutoutModel(page, { hold: 20_000 });
  await start(page);
  const other = await openImage(page, photo('other.png'));
  const slow = await openImage(page, photo('slow.png'));
  let ended = false;
  page.on('request', (request) => {
    if (request.url() === `${HELD_RUN}/ended`) ended = true;
  });

  // The slow photo's model starts, and holds its thread.
  const started = page.waitForRequest(`${HELD_RUN}/started`);
  await addLayer(page, 'layer:cutout', null, null, slow);
  await started;

  // Meanwhile the other photo is edited and saved...
  await addLayer(page, 'layer:filter', { look: 'bw' }, null, other);
  const file = await exported(page, { photoId: other });
  expect(file.mimeType).toBe('image/png');
  // ...before the model is done.
  expect(ended).toBe(false);
});

test('finding faces never stops the window', async ({ page }) => {
  await stubFaceModel(page, [{ x: 0.5, y: 0.5, size: 0.3 }], { hold: 4000 });
  await start(page);
  await call(page, 'open_image', {
    name: 'portrait.png',
    mimeType: 'image/png',
    data: makePng(400, 400).toString('base64'),
    photoId: null,
  });

  let faces: unknown;
  const stall = await longestStall(page, async () => {
    faces = (await call(page, 'get_scene', { photoId: null })).faces;
  });
  expect(faces).toHaveLength(1);
  // The look held the model's thread four seconds; the window ran on.
  expect(stall).toBeLessThan(1500);
});
