import type { Page } from '@playwright/test';
import { openImage, photoOf, start } from '../engine/agent';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  settle,
  test,
  ui,
} from '../fixtures';
import { expectFingerHit, expectFingerSized } from '../polish';
import { takePhotoTool } from '../screens/column';
import { photoBox, type XY } from '../selection/area-draw';
import { sheetPhoto } from '../text/sheet-photo';

/*
 * The perspective crop on a phone (360 × 560, the smallest): its corners
 * under a finger, with what it hides shown large, and its options in a
 * sheet.
 */

test.use({ viewport: { width: 360, height: 560 } });

const stage = (page: Page) => page.locator('[data-corner-stage]');
const corner = (page: Page, at: number) =>
  stage(page).locator(`[data-corner="${at}"]`);

const tools = async (page: Page) =>
  (
    ((await photoOf(page)) as { canvas?: { toolId: string }[] }).canvas ?? []
  ).map(({ toolId }) => toolId);

/** Drags a corner by a finger to a place of the photo; the loupe is over it on the way. */
async function fingerOn(page: Page) {
  const device = await page.context().newCDPSession(page);
  const touch = (type: string, points: { x: number; y: number }[]) =>
    device.send('Input.dispatchTouchEvent', {
      type: type as 'touchStart',
      touchPoints: points,
    });
  const loupe = page.locator('[data-loupe]');
  return async (k: number, [x, y]: XY, seen = false) => {
    const photo = await photoBox(page);
    const box = await corner(page, k).boundingBox();
    if (!box) throw new Error('no corner');
    const from = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    // Where it is pressed is beside its corner: that goes as far as the finger.
    const dot = await corner(page, k).locator('span').boundingBox();
    if (!dot) throw new Error('no corner');
    const end = {
      x: from.x + photo.left + photo.width * x - dot.x - dot.width / 2,
      y: from.y + photo.top + photo.height * y - dot.y - dot.height / 2,
    };
    await touch('touchStart', [from]);
    for (let i = 1; i <= 5; i++) {
      await touch('touchMove', [
        {
          x: from.x + ((end.x - from.x) * i) / 5,
          y: from.y + ((end.y - from.y) * i) / 5,
        },
      ]);
    }
    if (seen) await expect(loupe).toBeVisible();
    // At rest, then up: after a fling the browser takes the next tap as stopping it.
    await page.waitForTimeout(150);
    await touch('touchMove', [end]);
    await touch('touchEnd', []);
    await expect(loupe).toHaveCount(0);
  };
}

async function takePerspective(page: Page) {
  await takePhotoTool(page, 'Crop');
  await ui(page).column.getByRole('button', { name: 'Tool: Crop' }).tap();
  await page.getByRole('menuitem', { name: 'Perspective crop' }).tap();
}

test('the corners go with a finger, what it hides shown large, and every option is in the sheet', async ({
  page,
}) => {
  await start(page);
  const { file, corners } = sheetPhoto({
    width: 1200,
    height: 900,
    paper: [210, 297],
    focal: 26,
    lean: 35,
  });
  await openImage(page, file);
  await expect(page.locator('[data-slot="toast"]')).toHaveCount(0, {
    timeout: 15_000,
  });
  const before = await photoBox(page);
  await takePerspective(page);
  await expect(stage(page)).toBeVisible();
  await settle(page);
  // Nothing of the photo moves for it.
  expect(await photoBox(page)).toEqual(before);

  const drag = await fingerOn(page);
  for (const [k, to] of corners.entries()) await drag(k, to, k === 0);
  await expectFingerSized({ corners: stage(page).locator('[data-corner]') });
  for (const k of [0, 1, 2, 3]) await expectFingerHit(corner(page, k));

  // Its row: the shape found, the rest in a sheet, Done.
  await expectNoHorizontalOverflow(page);
  await ui(page).editor.getByRole('button', { name: 'Options' }).tap();
  const { column } = ui(page);
  await expect(column.getByRole('status')).toHaveAttribute(
    'data-shape-by',
    'lens',
  );
  await settle(page);
  await expectNoCutText(page, 'Perspective crop');
  await expectNoHorizontalOverflow(page);
  await expectFingerSized({
    papers: column.locator('[data-paper]'),
    'turned on its side': column.getByRole('button', {
      name: 'Turn the shape on its side',
    }),
    'start over': column.getByRole('button', { name: 'Start over' }),
    numbers: column.getByRole('spinbutton'),
  });
  await column.getByRole('button', { name: 'A4' }).tap();
  await column.getByRole('button', { name: 'Done', exact: true }).first().tap();
  await expect(column).toHaveCount(0);
  // The sheet away, the corners are where they were put, and Done crops.
  await expect(stage(page)).toBeVisible();
  expect(await tools(page)).not.toContain('layer:perspective-crop');
  await ui(page)
    .editor.locator('[data-bar]')
    .getByRole('button', { name: 'Done', exact: true })
    .first()
    .tap();
  await expect(stage(page)).toHaveCount(0);
  expect(await tools(page)).toContain('layer:perspective-crop');
});

test('corners put close together are still pressed one by one', async ({
  page,
}) => {
  await start(page);
  await openImage(
    page,
    sheetPhoto({
      width: 1200,
      height: 900,
      paper: [210, 297],
      focal: 26,
      lean: 35,
    }).file,
  );
  await expect(page.locator('[data-slot="toast"]')).toHaveCount(0, {
    timeout: 15_000,
  });
  await takePerspective(page);
  await expect(stage(page)).toBeVisible();
  // Without a drag: a corner pressed, then where it goes.
  await corner(page, 0).tap();
  await expect(corner(page, 0)).toHaveAttribute('aria-pressed', 'true');
  const box = await photoBox(page);
  await page.touchscreen.tap(
    box.left + box.width * 0.45,
    box.top + box.height * 0.45,
  );
  await expect(corner(page, 0)).toHaveAttribute('aria-pressed', 'false');
  const drag = await fingerOn(page);
  await drag(1, [0.55, 0.45]);
  await drag(2, [0.55, 0.55]);
  await drag(3, [0.45, 0.55]);
  await expect(stage(page).locator('[data-side]:visible')).toHaveCount(0);
  for (const k of [0, 1, 2, 3]) await expectFingerHit(corner(page, k));
});
