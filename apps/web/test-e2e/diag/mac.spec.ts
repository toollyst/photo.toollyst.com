import { createHash } from 'node:crypto';
import type { Page } from '@playwright/test';
import {
  addLayer,
  box,
  call,
  exported,
  newCanvas,
  setValues,
  start,
} from '../engine/agent';
import { test } from '../fixtures';

/* E-03's diagnosis, on the runner only; gone once read. */
test.use({ diskProfile: true });
test.describe.configure({ mode: 'serial', timeout: 900_000 });

const say = (what: string, value: unknown) =>
  console.log(`DIAG ${what} ${JSON.stringify(value)}`);
const toasts = (page: Page) =>
  page.locator('[data-slot=toast]').allInnerTexts();

async function merged(page: Page, name: string) {
  await start(page);
  say(
    name,
    await page.evaluate(async () => ({
      memory: (navigator as unknown as { deviceMemory: number }).deviceMemory,
      storage: await navigator.storage.estimate(),
      agent: navigator.userAgent,
    })),
  );
  const shots: string[] = [];
  for (let k = 0; k < 7; k++) {
    const photo = await newCanvas(page, 1400, 1050, '#606060', `Big ${k}`);
    await addLayer(
      page,
      'layer:shape',
      {
        shape: 'rect',
        fill: k % 2 ? '#ff2000' : '#20a0ff',
        placement: box(0.05 + k * 0.12, 0.2 + k * 0.05, 0.15, 0.3),
      },
      null,
      photo,
    );
    shots.push(photo);
  }
  const photo = shots.pop() as string;
  const { stepId } = await addLayer(
    page,
    'layer:stack',
    { photos: shots, mode: 'median', align: false },
    null,
    photo,
  );
  const out: Record<string, string> = {};
  for (const mode of ['median', 'mean', 'hdr', 'median']) {
    const from = Date.now();
    await setValues(page, stepId as string, { mode }, null, photo);
    const { bytes } = await exported(page, { photoId: photo, bits: 16 });
    const read = JSON.stringify(
      await call(page, 'get_photo', { photoId: photo, detail: null }, 'ask'),
    );
    out[mode] = createHash('sha1').update(bytes).digest('hex');
    say(`${name} ${mode}`, {
      ms: Date.now() - from,
      bytes: bytes.length,
      hash: out[mode],
      failed: /"failed":[^}]*}/.exec(read)?.[0],
      toasts: await toasts(page),
    });
  }
}

test('merge photos', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'deviceMemory', {
      get: () => 0.125,
    });
  });
  await merged(page, 'tight');
  const roomy = await page.context().newPage();
  await merged(roomy, 'roomy');
});

test('merge long', async ({ page }) => {
  type Client = {
    photoShown(id: string): unknown;
    photoProgress(id: string): unknown;
    holdMerge(): Promise<void>;
  };
  await start(page);
  const from = Date.now();
  const shots: string[] = [];
  for (let k = 0; k < 24; k++)
    shots.push(await newCanvas(page, 4000, 3000, '#808080', `Shot ${k}`));
  say('long shots', Date.now() - from);
  const photoId = shots.pop() as string;
  const held = page
    .evaluate(() =>
      (window as unknown as { __photoE2E: Client }).__photoE2E.holdMerge(),
    )
    .then(() => 'held');
  held.catch(() => {});
  await addLayer(
    page,
    'layer:stack',
    { photos: shots, mode: 'focus', align: false },
    null,
    photoId,
  );
  for (let k = 0; k < 80; k++) {
    const done = await Promise.race([
      held,
      page.waitForTimeout(5000).then(() => null),
    ]);
    say(`long ${Date.now() - from}`, {
      done,
      ...(await page.evaluate((id) => {
        const e2e = (window as unknown as { __photoE2E: Client }).__photoE2E;
        return { shown: e2e.photoShown(id), progress: e2e.photoProgress(id) };
      }, photoId)),
      toasts: await toasts(page),
    });
    if (done) break;
  }
});
