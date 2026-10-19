import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { connectHttp } from '@photo/director-mcp-http/testing';
import {
  FACE_RUNTIME_URLS,
  keptFaceModel,
  standInRuntime,
} from '@photo/engine/testing';

import {
  connectClaudeCode,
  expect,
  openPhotos,
  solidPhoto,
  test,
} from './fixtures';

/*
 * Models run in the engine's model worker, in the app as in a browser: the
 * app's content policy lets it start, and a model holding its thread for
 * seconds leaves the window running.
 */

test('the face model runs in its own worker, and the window never waits on it', async ({
  launch,
  dataFolder,
}) => {
  // The face model as a past download left it, so nothing downloads.
  const kept = join(dataFolder, 'files', ...keptFaceModel.path);
  mkdirSync(dirname(kept), { recursive: true });
  writeFileSync(kept, new Uint8Array(keptFaceModel.bytes));
  const { app, page } = await launch();
  // Its runtime holds its thread four seconds for each look.
  await app.context().route(FACE_RUNTIME_URLS, (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      headers: { 'Access-Control-Allow-Origin': '*' },
      body: standInRuntime([{ x: 0.5, y: 0.5, size: 0.3 }], 4000),
    }),
  );
  await openPhotos(page, [solidPhoto('face.png', 200, 200, [180, 140, 120])]);
  const { url, token } = await connectClaudeCode(page, 'Look only');
  const agent = await connectHttp(url, token);

  // A timer in the window, and the longest it went without running.
  await page.evaluate(() => {
    const watch = { last: performance.now(), most: 0, timer: 0 };
    watch.timer = window.setInterval(() => {
      const now = performance.now();
      watch.most = Math.max(watch.most, now - watch.last);
      watch.last = now;
    }, 20);
    (window as unknown as { __stall: typeof watch }).__stall = watch;
  });
  const scene = await agent.callTool('get_scene', { photoId: null });
  const stall = await page.evaluate(() => {
    const watch = (
      window as unknown as { __stall: { most: number; timer: number } }
    ).__stall;
    clearInterval(watch.timer);
    return watch.most;
  });
  expect(scene.isError).toBeFalsy();
  expect((scene.structuredContent as { faces: unknown[] }).faces).toHaveLength(
    1,
  );
  expect(stall).toBeLessThan(1500);
  await agent.close();
});
