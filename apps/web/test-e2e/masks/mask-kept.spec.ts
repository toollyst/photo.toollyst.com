import type { Page } from '@playwright/test';
import { initializeCanvas, readPsd } from 'ag-psd';
import {
  addLayer,
  call,
  colorsAt,
  exported,
  launchFile,
  openImage,
  photos,
  standInLaunchQueue,
  start,
} from '../engine/agent';
import { savedProject } from '../engine/models/kept';
import { expect, stubAgPsd, test } from '../fixtures';
import {
  apart,
  keepPicture,
  openAgain,
  openKept,
  toolsNow,
} from '../selection/area-work';
import { selectArea } from '../selection/selection';
import { thingsPhoto } from '../things';
import { agentOnMask, maskInHand, rested, rowMask } from './mask';

/*
 * Masks kept with the photo (docs/build/items/S-24.md): opened again,
 * duplicated and saved as a Photoshop file they draw the same, and no model
 * runs; put on another photo, they are found there.
 */

test.use({ diskProfile: true });
test.setTimeout(60_000);

initializeCanvas(
  () => {
    throw new Error('No canvas here');
  },
  (width, height) =>
    ({
      width,
      height,
      data: new Uint8ClampedArray(width * height * 4),
    }) as ImageData,
);

/** Everything a mask can hold: a part off, found, painted and refined, a correction for one layer only, one clipped by another. */
async function everyMask(page: Page) {
  const sky = (await addLayer(page, 'layer:adjust', { exposure: -60 })) as {
    stepId: string;
  };
  const on = { mask: sky.stepId };
  await selectArea(page, { kind: 'sky', how: 'add', ...on });
  await selectArea(page, { kind: 'subject', how: 'subtract', ...on });
  await selectArea(page, {
    kind: 'rect',
    how: 'subtract',
    xy: [0.4, 0, 0.3, 1],
    ...on,
  });
  await agentOnMask(page, sky.stepId, 'off', { part: 3 });
  await agentOnMask(page, sky.stepId, 'refine', { amount: 1 });
  const placement = { x: 0.1, y: 0.6, width: 0.4, height: 0.35, rotation: 0 };
  const shape = (await addLayer(page, 'layer:shape', {
    shape: 'ellipse',
    fill: '#ffcc00',
    placement,
  })) as { layerId: string };
  const gray = (await addLayer(page, 'layer:adjust', {
    saturation: -100,
    mask: 'rect',
    maskArea: { x: 0, y: 0, width: 0.3, height: 1 },
  })) as { stepId: string };
  const clip = (id: string) =>
    call(page, 'clip', {
      photoId: null,
      ids: [id],
      by: 'below',
      hide: null,
      brightness: null,
    });
  await clip(gray.stepId);
  const fill = (await addLayer(page, 'layer:fill', {
    color: '#0044ff',
    mask: 'linear',
  })) as { stepId: string };
  await clip(fill.stepId);
  await rested(page);
  return { sky: sky.stepId, shape: shape.layerId };
}

const bytesOf = async (page: Page, photoId: string | null = null) =>
  (await exported(page, { photoId })).bytes;

test('a work and a project opened again, a duplicate and a .psd: the same picture, and no model runs', async ({
  page,
}) => {
  await stubAgPsd(page);
  await standInLaunchQueue(page);
  const models = await openKept(page);
  await everyMask(page);
  const [{ photoId }] = await photos(page);
  const first = await bytesOf(page);
  const { runs } = models;
  expect(runs.sky).toBe(1);
  const before = { ...runs };

  await openAgain(page);
  expect(Buffer.compare(await bytesOf(page), first)).toBe(0);
  // Its masks are there to be changed, as they were.
  await rowMask(page, /^Mask of Brightness & color$/)
    .last()
    .click();
  await expect(maskInHand(page)).toBeVisible();
  await page.keyboard.press('Escape');

  const copy = (await call(page, 'duplicate_photo', { photoId })) as {
    photoId: string;
  };
  await rested(page);
  expect(copy.photoId).not.toBe(photoId);
  expect(Buffer.compare(await bytesOf(page, copy.photoId), first)).toBe(0);
  // What its layers are clipped by are its own: the first one's shape gone, it is the same.
  await call(page, 'show', { what: 'photo', photoId });
  await call(page, 'close_photo', { photoId });
  expect(Buffer.compare(await bytesOf(page, copy.photoId), first)).toBe(0);

  await keepPicture(page, 'photo');
  const psd = await exported(page, { photoId: copy.photoId, format: 'psd' });
  const read = readPsd(new Uint8Array(psd.bytes), {
    useImageData: true,
    skipLayerImageData: true,
  });
  const { imageData } = read;
  if (!imageData) throw new Error('no merged picture');
  await page.evaluate(
    ({ data, width, height }) => {
      const host = window as unknown as {
        __pictures: Record<string, ImageData>;
      };
      const bytes = Uint8ClampedArray.from(atob(data), (c) => c.charCodeAt(0));
      host.__pictures.psd = new ImageData(bytes, width, height);
    },
    {
      data: Buffer.from(imageData.data as Uint8ClampedArray).toString('base64'),
      width: imageData.width,
      height: imageData.height,
    },
  );
  expect((await apart(page, 'photo', 'psd')).most).toBeLessThanOrEqual(1);

  const project = await savedProject(page);
  await start(page);
  await launchFile(page, project);
  await rested(page);
  expect(Buffer.compare(await bytesOf(page), first)).toBe(0);
  expect(runs).toEqual(before);
});

test('a refined sky mask copied to another photo is on that one’s sky, with none of the first one’s pixels', async ({
  page,
}) => {
  const models = await openKept(page);
  const { sky } = await everyMask(page);
  const [first] = await photos(page);
  const kept = JSON.stringify(
    await call(page, 'get_photo', { photoId: null, detail: sky }, 'ask'),
  );
  const assets = [...kept.matchAll(/"asset":"([^"]+)"/g)].map(([, id]) => id);
  expect(assets.length).toBeGreaterThan(1);
  const other = await openImage(page, thingsPhoto('other.png', 0.5));
  expect(await toolsNow(page)).toEqual([]);
  const ran = models.runs.sky;
  await call(page, 'copy_to_all_photos', { photoId: first.photoId });
  await rested(page);
  const there = JSON.stringify(
    await call(page, 'get_photo', { photoId: other, detail: 'layers' }, 'ask'),
  );
  const steps = [...there.matchAll(/"stepId":"([^"]+)"/g)].map(([, id]) => id);
  for (const id of steps) {
    const all = JSON.stringify(
      await call(page, 'get_photo', { photoId: other, detail: id }, 'ask'),
    );
    for (const asset of assets) expect(all).not.toContain(asset);
  }
  await expect.poll(() => models.runs.sky).toBeGreaterThan(ran);
  // Its upper half is the sky, its lower isn't; neither is anyone in it.
  const [up, down] = await colorsAt(
    page,
    [
      [0.95, 0.1],
      [0.95, 0.9],
    ],
    other,
  );
  expect(up[0]).toBeLessThan(200);
  expect(down).toEqual([255, 255, 255]);
});
