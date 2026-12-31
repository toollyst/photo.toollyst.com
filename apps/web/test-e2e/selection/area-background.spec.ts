import type { Page } from '@playwright/test';
import { addLayer, call, openImage, paste, photos } from '../engine/agent';
import { expect, photo, test, ui } from '../fixtures';
import { setEdge } from '../masks/refined';
import { THINGS, thingsPhoto } from '../things';
import { take, type XY } from './area-draw';
import {
  aimLine,
  apart,
  type Box,
  doWork,
  idle,
  keepPicture,
  openAgain,
  openKept,
  pixelsOf,
  selectionAgain,
  stepsNow,
  toolsNow,
} from './area-work';
import { finder, openThings, THINGS_SIZE } from './find';
import { edgeThere, selectArea } from './selection';

/*
 * Only what is selected is kept, the rest clear (docs/build/items/S-23.md):
 * of the photo by the cut-out it has, given what to keep; of a layer by its
 * mask.
 */

const ALL = ['cutout', 'sky', 'depth', 'objects', 'people', 'erase'];
const [W, H] = THINGS_SIZE;
const BALL: Box = [370, 210, 510, 350];
const rectOf = ([left, top, right, bottom]: Box) => ({
  kind: 'rect',
  xy: [left / W, top / H, (right - left) / W, (bottom - top) / H],
});

/** How far the alpha of a kept picture is from the selection's mask, at the most. */
const alphaOff = (page: Page, name: string) =>
  page.evaluate(async (name) => {
    type Host = {
      __pictures: Record<string, ImageData>;
      __photoE2E: {
        selectionMask(): Promise<{
          width: number;
          height: number;
          data: Uint8Array;
        }>;
      };
    };
    const host = window as unknown as Host;
    const mask = await host.__photoE2E.selectionMask();
    const picture = host.__pictures[name];
    if (mask.width !== picture.width) throw new Error('another size');
    let most = 0;
    let soft = 0;
    for (let p = 0; p < mask.data.length; p++) {
      const alpha = picture.data[p * 4 + 3];
      most = Math.max(most, Math.abs(alpha - mask.data[p]));
      if (alpha > 0 && alpha < 255) soft++;
    }
    return { most, soft };
  }, name);

test('a subject refined: the alpha is its mask, no model runs, and the background comes back as it was', async ({
  page,
}) => {
  const models = await openThings(page, { items: ALL });
  await keepPicture(page, 'before');
  await take(page, 'm');
  await finder(page, 'subject').click();
  await edgeThere(page);
  await setEdge(page, 'Soften edge', 3);
  await edgeThere(page);
  const ran = { ...models.runs };
  await doWork(page, 'background');
  await expect.poll(() => toolsNow(page)).toEqual(['layer:cutout']);
  await idle(page);
  await keepPicture(page, 'cut');
  const off = await alphaOff(page, 'cut');
  expect(off.most).toBeLessThanOrEqual(1);
  expect(off.soft).toBeGreaterThan(500);
  expect(models.runs).toEqual(ran);
  // The photo's own button brings it back.
  await page.keyboard.press('Escape');
  await call(page, 'select', { photoId: null, id: 'source', same: null });
  await page.keyboard.press('ControlOrMeta+d');
  await ui(page)
    .column.getByRole('button', { name: 'Bring the background back' })
    .click();
  await expect.poll(() => toolsNow(page)).toEqual([]);
  await idle(page);
  await keepPicture(page, 'back');
  expect((await apart(page, 'before', 'back')).count).toBe(0);
});

test('over a cut-out with a color behind it there is one still, and clear; not the same after the selection changes, one', async ({
  page,
}) => {
  await openThings(page, { items: ALL });
  await addLayer(page, 'layer:cutout', {
    background: 'color',
    color: '#ffcc00',
  });
  await idle(page);
  await selectArea(page, rectOf(BALL));
  await edgeThere(page);
  await selectionAgain(page);
  await doWork(page, 'background');
  await expect
    .poll(async () => (await stepsNow(page))[0].values?.background)
    .not.toBe('color');
  expect(await toolsNow(page)).toEqual(['layer:cutout']);
  await idle(page);
  await keepPicture(page, 'ball');
  const places: XY[] = [THINGS.ball.at, THINGS.box.at];
  expect((await pixelsOf(page, 'ball', places)).map((p) => p[3])).toEqual([
    255, 0,
  ]);
  // Another selection, again: that is what is kept.
  await selectArea(page, rectOf([430, 50, 550, 150]));
  await edgeThere(page);
  await selectionAgain(page);
  await doWork(page, 'background');
  await expect
    .poll(async () => {
      await idle(page);
      await keepPicture(page, 'box');
      return (await pixelsOf(page, 'box', places)).map((p) => p[3]);
    })
    .toEqual([0, 255]);
  expect(await toolsNow(page)).toEqual(['layer:cutout']);
});

test.describe('kept', () => {
  test.use({ diskProfile: true });

  test('cropped, and opened again, it is the same place of the photo; and stays this photo’s when what was done is copied', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await openKept(page);
    await selectArea(page, rectOf(BALL));
    await edgeThere(page);
    await selectionAgain(page);
    await doWork(page, 'background');
    await expect.poll(() => toolsNow(page)).toEqual(['layer:cutout']);
    await addLayer(page, 'layer:crop', {
      area: { x: 0.5, y: 0.5, width: 0.5, height: 0.5 },
    });
    await idle(page);
    await keepPicture(page, 'cropped');
    const at = (x: number, y: number): XY => [x - W / 2, y - H / 2];
    const alphas = async (name: string) =>
      (
        await pixelsOf(page, name, [
          at(440, 280),
          at(372, 212),
          at(366, 280),
          at(520, 280),
        ])
      ).map((p) => p[3]);
    expect(await alphas('cropped')).toEqual([255, 255, 0, 0]);

    const other = await openImage(page, photo('other.png', 600, 400));
    const [first] = await photos(page);
    await call(page, 'copy_to_all_photos', { photoId: first.photoId });
    const there = JSON.stringify(
      await call(page, 'get_photo', { photoId: other, detail: null }),
    );
    expect(there).toContain('layer:crop');
    expect(there).not.toContain('layer:cutout');

    await call(page, 'show', { what: 'photo', photoId: first.photoId });
    await openAgain(page);
    expect(await toolsNow(page)).toContain('layer:cutout');
    await keepPicture(page, 'reopened');
    expect(await alphas('reopened')).toEqual([255, 255, 0, 0]);
  });
});

test('of a picture laid on it, by its mask: the photo is as it was', async ({
  page,
}) => {
  await openThings(page, { items: ALL });
  await paste(page, [thingsPhoto('product.png', 0.5)]);
  await expect.poll(async () => (await toolsNow(page)).length).toBe(1);
  await idle(page);
  const [laid] = await stepsNow(page);
  const placed = laid.values?.placement as {
    x: number;
    y: number;
    width: number;
    height: number;
  };
  // The ball in it, wherever it was laid.
  const ball: Box = [
    Math.round((placed.x + placed.width * 0.62) * W),
    Math.round((placed.y + placed.height * 0.53) * H),
    Math.round((placed.x + placed.width * 0.84) * W),
    Math.round((placed.y + placed.height * 0.87) * H),
  ];
  await selectArea(page, rectOf(ball));
  await edgeThere(page);
  await selectionAgain(page);
  // How much of it is said is by how wide the letters are.
  await expect(aimLine(page)).toHaveText(/^‘product’/);
  await doWork(page, 'background');
  await expect
    .poll(async () => (await stepsNow(page))[0].values?.mask)
    .toBe('rect');
  await idle(page);
  await keepPicture(page, 'kept');
  const spot = (x: number, y: number): XY => [
    (placed.x + placed.width * x) * W,
    (placed.y + placed.height * y) * H,
  ];
  const [inBall, inBox] = await pixelsOf(page, 'kept', [
    spot(440 / 600, 280 / 400),
    spot(490 / 600, 100 / 400),
  ]);
  expect(inBall.slice(0, 3)).toEqual([40, 60, 200]);
  // The photo under it shows there, as solid as it was.
  expect(inBox[3]).toBe(255);
  expect(await toolsNow(page)).toHaveLength(1);
});
