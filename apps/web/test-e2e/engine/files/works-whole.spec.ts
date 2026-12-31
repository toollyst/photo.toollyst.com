import type { Page } from '@playwright/test';

import { expect, HELD_RUN, stubCutoutModel, test } from '../../fixtures';
import { libraryOf } from '../../home/library';
import {
  addLayer,
  box,
  call,
  exported,
  launchFile,
  standInLaunchQueue,
  start,
} from '../agent';
import { scene } from '../models/every-model';
import {
  answersSaved,
  drawn,
  failing,
  idle,
  isSaved,
  reopened,
  savedProject,
} from '../models/kept';
import { keptText, openFromDisk } from './on-disk';

/*
 * A work opened again is as it was left (docs/build/items/S-37.md): the
 * photos its layers read open with it, and what took long to work out, by
 * no model at all, is there.
 */

test.use({ diskProfile: true });
test.describe.configure({ timeout: 120_000 });

const home = (page: Page) =>
  call(page, 'show', { what: 'home', photoId: null });

test('photos put on a photo, on those too, and in a collage are there when it alone is opened again', async ({
  page,
}) => {
  await start(page);
  const open = async (name: string, width: number, height: number) => {
    await home(page);
    const id = await openFromDisk(page, scene(width, height, name));
    await idle(page);
    return id;
  };
  const deep = await open('deep.png', 300, 200);
  await addLayer(page, 'layer:adjust', { exposure: -35 }, null, deep);
  const badge = await open('badge.png', 420, 300);
  await addLayer(
    page,
    'layer:image',
    { photos: [deep], placement: box(0.5, 0.5, 0.4, 0.4) },
    null,
    badge,
  );
  const beside = await open('beside.png', 500, 700);
  const base = await open('base.png', 900, 600);
  await addLayer(
    page,
    'layer:image',
    { photos: [badge], placement: box(0.05, 0.4, 0.4, 0.5) },
    null,
    base,
  );
  await addLayer(page, 'layer:collage', { photos: [beside] }, null, base);
  await idle(page);
  const { bytes } = await exported(page, { photoId: base });
  await expect.poll(() => isSaved(page)).toBe(true);

  // By its address, and from Home in a window that has none of them open.
  await reopened(page);
  expect(await failing(page, base)).toEqual([]);
  const again = await exported(page, { photoId: base });
  expect(Buffer.compare(again.bytes, bytes)).toBe(0);
  await page.goto('/');
  await libraryOf(page).press('base.png').dblclick();
  await expect(page).toHaveURL(/\/works\//);
  await idle(page);
  const once = await exported(page, { photoId: base });
  expect(Buffer.compare(once.bytes, bytes)).toBe(0);
});

test('what is changed while a model works on the photo is kept, though the window goes before it is done', async ({
  page,
}) => {
  await stubCutoutModel(page, { hold: 20_000 });
  await start(page);
  const photoId = await openFromDisk(page, scene(600, 400));
  await idle(page);
  let ended = false;
  page.on('request', (request) => {
    if (request.url() === `${HELD_RUN}/ended`) ended = true;
  });
  const started = page.waitForRequest(`${HELD_RUN}/started`);
  await addLayer(page, 'layer:cutout', null, null, photoId);
  await started;
  await addLayer(page, 'layer:adjust', { exposure: 23 }, null, photoId);
  await expect
    .poll(() => keptText(page, photoId, 'document.json'), { timeout: 10_000 })
    .toContain('"exposure":23');
  expect(ended).toBe(false);
  // And at once when the window is about to go.
  await addLayer(page, 'layer:adjust', { exposure: 24 }, null, photoId);
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect
    .poll(() => keptText(page, photoId, 'document.json'), { timeout: 2_000 })
    .toContain('"exposure":24');
  expect(ended).toBe(false);
});

/** A wide hole filled from what is round it: seconds of work here. */
const fillWide = (page: Page, photoId: string) =>
  addLayer(
    page,
    'layer:inpaint',
    {
      fill: 'texture',
      mask: 'area',
      maskSelection: {
        parts: [
          {
            op: 'add',
            shape: {
              kind: 'rect',
              rect: { x: 0.2, y: 0.25, width: 0.6, height: 0.5 },
            },
          },
        ],
        feather: 0,
        invert: false,
      },
    },
    null,
    photoId,
  );

test('a wide place filled from around it is not filled anew: its work and its project file opened again', async ({
  page,
}) => {
  await standInLaunchQueue(page);
  await start(page);
  const since = Date.now();
  const { photoId, bytes } = await drawn(
    page,
    { runs: {} } as never,
    [2600, 1700],
    fillWide,
  );
  const took = Date.now() - since;
  const files = Object.keys(await answersSaved(page, photoId, 1));
  expect(files.some((key) => key.startsWith('fill-app-'))).toBe(true);
  const project = await savedProject(page);

  const from = Date.now();
  await reopened(page);
  const again = await exported(page, { photoId });
  expect(Buffer.compare(again.bytes, bytes)).toBe(0);
  // Half a minute here to fill, against a few seconds to open.
  expect(Date.now() - from).toBeLessThan(took / 2);
  await call(page, 'close_photo', { photoId });
  await home(page);
  await launchFile(page, project);
  await idle(page);
  const other = await exported(page);
  expect(Buffer.compare(other.bytes, bytes)).toBe(0);
});
