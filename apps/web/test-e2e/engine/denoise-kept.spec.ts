import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures';
import {
  addLayer,
  call,
  colorsAt,
  exported,
  launchFile,
  openImage,
  type Point,
  photos,
  setValues,
  standInLaunchQueue,
  start,
} from './agent';
import { noiseModel, noisyPhoto, progressOf } from './noise';
import { keptOf, keptText, openFromDisk } from './on-disk';

/*
 * What the noise model drew stays with the photo's work and in its project
 * file (S-14; the user, 2026-12-25): opened again it is as it was left, and
 * the model draws nothing twice. Edits made while it works are kept too.
 */

// Hundreds of megabytes: more than a private window has on a small machine.
test.use({ diskProfile: true });
test.describe.configure({ timeout: 240_000 });

const idle = (page: Page) =>
  expect(page.locator('[aria-busy="true"]')).toHaveCount(0, {
    timeout: 120_000,
  });

const POINTS: Point[] = [0.1, 0.33, 0.62, 0.9].flatMap((x): Point[] => [
  [x, 0.2],
  [x, 0.7],
]);

/** The work's own address opens it again. */
async function opened(page: Page) {
  await page.waitForFunction(() => '__photoE2E' in window);
  await expect.poll(async () => (await photos(page)).length).toBe(1);
}

const answersIn = async (page: Page, photoId: string) =>
  Object.entries(await keptOf(page, photoId)).filter(([path]) =>
    path.startsWith('answers/'),
  );

test('a work opened again asks the model nothing, and is the same to the pixel', async ({
  page,
}) => {
  const model = await noiseModel(page);
  await start(page);
  const photoId = await openFromDisk(page, noisyPhoto(3000, 2000));
  // With a mask it is a layer, over a crop put in later.
  const { stepId } = await addLayer(page, 'layer:denoise', {
    strength: 70,
    mask: 'linear',
  });
  await addLayer(page, 'layer:adjust', { exposure: 20 });
  await idle(page);
  const all = model.tiles.length;
  const before = await colorsAt(page, POINTS);
  await expect
    .poll(async () => (await answersIn(page, photoId)).length, {
      timeout: 30_000,
    })
    .toBe(2);
  // Nothing is lost of them, and they are smaller than their pixels.
  for (const [, size] of await answersIn(page, photoId)) {
    expect(size).toBeGreaterThan(0);
    expect(size).toBeLessThan(3000 * 2000 * 3);
  }

  await page.reload();
  await opened(page);
  await idle(page);
  expect(await colorsAt(page, POINTS)).toEqual(before);
  // Another strength is only mixed again; a crop under it is another picture.
  await setValues(page, stepId as string, { strength: 40 });
  await idle(page);
  expect(model.tiles).toHaveLength(all);
  const names = (list: [string, number][]) => list.map(([name]) => name);
  const old = names(await answersIn(page, photoId));
  await addLayer(page, 'layer:crop', {
    area: { x: 0, y: 0, width: 0.9, height: 1 },
  });
  await idle(page);
  expect(model.tiles.length).toBeGreaterThan(all);
  await expect
    .poll(async () => {
      const now = names(await answersIn(page, photoId));
      // Those before the crop too: undone, the model has nothing to do.
      return now.length === 4 && old.every((name) => now.includes(name));
    })
    .toBe(true);
  // Without the layer, and the history that would bring it back, nothing uses them.
  await call(page, 'remove', { photoId, id: stepId });
  await call(page, 'history', { photoId, action: 'clear' });
  await expect
    .poll(() => answersIn(page, photoId), { timeout: 20_000 })
    .toHaveLength(0);
});

test('a snapshot keeps what the model drew for it, though the photo is cropped after', async ({
  page,
}) => {
  const model = await noiseModel(page);
  await start(page);
  const photoId = await openFromDisk(page, noisyPhoto(3000, 2000));
  await addLayer(page, 'layer:denoise', { strength: 70, mask: 'linear' });
  await idle(page);
  const before = await colorsAt(page, POINTS);
  const { snapshotId } = await call(page, 'snapshots', {
    photoId,
    action: 'take',
    snapshotId: null,
    name: 'Whole',
  });
  await addLayer(page, 'layer:crop', {
    area: { x: 0, y: 0, width: 0.9, height: 1 },
  });
  await idle(page);
  // Of both: the document's own, and the snapshot's.
  await expect
    .poll(async () => (await answersIn(page, photoId)).length, {
      timeout: 30_000,
    })
    .toBe(4);
  const all = model.tiles.length;

  await page.reload();
  await opened(page);
  await idle(page);
  await call(page, 'snapshots', {
    photoId,
    action: 'restore',
    snapshotId,
    name: null,
  });
  await idle(page);
  expect(await colorsAt(page, POINTS)).toEqual(before);
  expect(model.tiles).toHaveLength(all);
});

test('a project opens as it was left; one handed to an agent is without what the model drew', async ({
  page,
}) => {
  const model = await noiseModel(page);
  await standInLaunchQueue(page);
  await start(page);
  await launchFile(page, noisyPhoto(1500, 1000));
  await addLayer(page, 'layer:denoise', { strength: 80 });
  await idle(page);
  const before = await colorsAt(page, POINTS);
  const all = model.tiles.length;
  const handed = await exported(page, { format: 'project' });
  expect(handed.bytes.includes('answers/')).toBe(false);
  await call(page, 'close_photo', { photoId: null });
  await launchFile(page, {
    name: 'handed.toollyst',
    mimeType: '',
    buffer: handed.bytes,
  });
  await idle(page);
  expect(await colorsAt(page, POINTS)).toEqual(before);
  // It is the same picture: this window still has what was drawn of it.
  expect(model.tiles).toHaveLength(all);
});

test('an edit made while the model works is kept within seconds, and closing then asks nothing', async ({
  page,
  leavePrompts,
}) => {
  const model = await noiseModel(page, { held: true });
  await start(page);
  const photoId = await openFromDisk(page, noisyPhoto(3000, 2000));
  await addLayer(page, 'layer:denoise', { strength: 70 });
  model.let(3);
  await expect
    .poll(async () => (await progressOf(page, photoId))?.done)
    .toBe(3);
  await addLayer(page, 'layer:adjust', { exposure: 35 });
  await expect
    .poll(() => keptText(page, photoId, 'document.json'), { timeout: 3000 })
    .toContain('"exposure":35');
  expect(leavePrompts).toEqual([]);
  await page.reload();
  expect(leavePrompts).toEqual([]);
  await page.waitForFunction(() => '__photoE2E' in window);
  await expect
    .poll(async () => (await progressOf(page, photoId))?.total)
    .toBeGreaterThan(10);
  const { layers } = (await call(page, 'get_photo', {
    photoId,
    detail: 'layers',
  })) as { layers: unknown };
  expect(JSON.stringify(layers)).toContain('35');
  model.let();
  await idle(page);
});

test('put on a layer it is drawn all the same, though the layer is made again as tiles come', async ({
  page,
}) => {
  const model = await noiseModel(page, { each: 30 });
  await start(page);
  await openImage(page, noisyPhoto(900, 600));
  const { stepId } = await addLayer(page, 'layer:denoise', { strength: 70 });
  await idle(page);
  await call(page, 'group_into_layer', {
    photoId: null,
    stepIds: [stepId],
    name: 'Clean',
    layerId: null,
  });
  await idle(page);
  const read = await call(page, 'get_photo', { photoId: null, detail: null });
  expect(JSON.stringify(read)).not.toContain('detached');
  expect(read.failed ?? []).toEqual([]);
  // Four tiles of the photo, and four of the layer, which has nothing on it.
  expect(model.tiles).toHaveLength(8);
});

test('on a layer with something on it, it is kept and asked of no model again', async ({
  page,
}) => {
  const model = await noiseModel(page);
  await start(page);
  // One that has a smaller copy, drawn on the layer a step at a time.
  const photoId = await openFromDisk(page, noisyPhoto(3000, 2000));
  const { layerId } = await addLayer(page, 'layer:shape', {
    fill: '#c04020',
    placement: { x: 10, y: 10, width: 60, height: 60, rotation: 12 },
  });
  await addLayer(page, 'layer:denoise', { strength: 70 }, layerId as string);
  await idle(page);
  await expect
    .poll(async () => (await answersIn(page, photoId)).length, {
      timeout: 30_000,
    })
    .toBe(2);
  const all = model.tiles.length;
  const before = (await exported(page)).bytes;
  await page.reload();
  await opened(page);
  await idle(page);
  expect(Buffer.compare((await exported(page)).bytes, before)).toBe(0);
  expect(model.tiles).toHaveLength(all);
});
