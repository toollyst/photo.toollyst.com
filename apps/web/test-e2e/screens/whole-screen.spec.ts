import type { Page } from '@playwright/test';
import { addLayer } from '../engine/agent';
import {
  expect,
  openWithPicker,
  settle,
  solidPhoto,
  test,
  ui,
} from '../fixtures';
import { steps } from './add-sheet';

/*
 * How the whole window looks (docs/build/items/N-22.md): the photo alone,
 * dark round it, and the photo in a second window. Nothing is an edit.
 */

const RED: [number, number, number] = [200, 40, 40];

async function open(page: Page) {
  await page.goto('/');
  await openWithPicker(page, [
    solidPhoto('red.png', 900, 600, RED),
    solidPhoto('blue.png', 900, 600, [40, 60, 200]),
  ]);
  await settle(page);
  await page.locator('[data-open-photo]').first().click();
  await settle(page);
}

/** A pixel of the page as it is seen. */
async function seen(page: Page, x: number, y: number) {
  const shot = await page.screenshot({ clip: { x, y, width: 1, height: 1 } });
  return page.evaluate(async (data) => {
    const picture = await createImageBitmap(
      await (await fetch(`data:image/png;base64,${data}`)).blob(),
    );
    const canvas = new OffscreenCanvas(1, 1);
    const context = canvas.getContext('2d');
    context?.drawImage(picture, 0, 0);
    return [...(context?.getImageData(0, 0, 1, 1).data ?? [])].slice(0, 3);
  }, shot.toString('base64'));
}

test('the photo alone on the screen, its keys still there, and everything again', async ({
  page,
}) => {
  await open(page);
  const { topBar, dock, column, stage } = ui(page);
  const before = await stage.boundingBox();
  await page.keyboard.press('Shift+ControlOrMeta+Enter');
  await expect(topBar).toHaveCount(0);
  await expect(dock).toHaveCount(0);
  await expect(column).toHaveCount(0);
  await expect
    .poll(async () => (await stage.boundingBox())?.width)
    .toBeGreaterThan((before?.width ?? 0) * 1.05);
  // A tool is taken by its key, and works.
  await page.keyboard.press('b');
  const box = await stage.boundingBox();
  if (!box) throw new Error('no photo');
  await page.mouse.move(box.x + 100, box.y + 100);
  await page.mouse.down();
  await page.mouse.move(box.x + 200, box.y + 180, { steps: 4 });
  await page.mouse.up();
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await steps(page)).length).toBe(1);
  await page.keyboard.press('v');
  await page.getByRole('button', { name: 'Everything again' }).click();
  await expect(topBar).toBeVisible();
  await expect(dock).toBeVisible();
  expect(await stage.boundingBox()).toEqual(before);
});

test('dark round the photo: dim, then black, then as it was; the photo as bright and as pressed as ever', async ({
  page,
}) => {
  await open(page);
  const { stage, dock } = ui(page);
  const box = await stage.boundingBox();
  if (!box) throw new Error('no photo');
  const inside = [box.x + 40, box.y + 40] as const;
  const outside = [box.x + 40, box.y - 30] as const;
  const bright = await seen(page, ...outside);
  const photo = await seen(page, ...inside);
  await page.keyboard.press('Alt+l');
  await expect(page.locator('[data-lights="dim"]')).toBeVisible();
  await expect
    .poll(async () => (await seen(page, ...outside))[0])
    .toBeLessThan(bright[0] / 3);
  expect(await seen(page, ...inside)).toEqual(photo);
  await page.keyboard.press('Alt+l');
  await expect.poll(() => seen(page, ...outside)).toEqual([0, 0, 0]);
  expect(await seen(page, ...inside)).toEqual(photo);
  // Turned, and larger than its room: bright to the stage's edge, and dark past it.
  await page.keyboard.press('Shift+h');
  await page.locator('[data-turn-bar]').getByRole('textbox').fill('30');
  await page.keyboard.press('Enter');
  await page.locator('[data-turn-bar]').getByRole('textbox').blur();
  await page.keyboard.press('ControlOrMeta+1');
  for (let i = 0; i < 6; i++) await page.keyboard.press('ControlOrMeta+=');
  const room = await page.locator('[data-stage]').first().boundingBox();
  if (!room) throw new Error('no stage');
  for (const [dx, dy] of [
    [4, 300],
    [room.width - 4, 300],
    [300, 4],
  ])
    await expect
      .poll(() => seen(page, room.x + dx, room.y + dy))
      .toEqual(photo);
  expect(await seen(page, room.x + room.width + 6, room.y + 300)).toEqual([
    0, 0, 0,
  ]);
  await page.keyboard.press('ControlOrMeta+0');
  await page.locator('[data-turn-bar]').getByRole('button').last().click();
  // It goes with the photo.
  await page.keyboard.press('ControlOrMeta+-');
  await expect.poll(() => seen(page, ...inside)).toEqual([0, 0, 0]);
  await dock.getByRole('button', { name: 'Hand tool' }).click();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-lights]')).toHaveCount(0);
});

test('the photo in a second window: what is done here shows there, kept or along, and gone with this one', async ({
  page,
}) => {
  await open(page);
  const opened = page.waitForEvent('popup');
  await page.keyboard.press('ControlOrMeta+k');
  await page.keyboard.type('secondary display');
  await page.keyboard.press('Enter');
  const there = await opened;
  const shown = there.locator('[data-second-screen]');
  await expect(shown).toBeVisible();
  await expect(there).toHaveTitle(/^red\.png/);
  const middle = async () => {
    const size = await there.evaluate(() => [innerWidth, innerHeight]);
    return seen(there, Math.round(size[0] / 2), Math.round(size[1] / 2));
  };
  const near = (color: number[], want: number[]) =>
    color.every((value, i) => Math.abs(value - want[i]) < 12);
  await expect.poll(async () => near(await middle(), RED)).toBe(true);
  await addLayer(page, 'layer:fill', { color: '#20c060' });
  await expect.poll(async () => near(await middle(), [32, 192, 96])).toBe(true);

  // Another photo here is another there, until one is kept.
  await page.locator('[data-open-photo]').last().click();
  await expect.poll(async () => near(await middle(), [40, 60, 200])).toBe(true);
  await shown.hover();
  await there.getByRole('button', { name: 'Keep this photo here' }).click();
  await page.locator('[data-open-photo]').first().click();
  await settle(page);
  expect(near(await middle(), [40, 60, 200])).toBe(true);

  // Zoomed there by its own wheel, and the editor's view left alone.
  const mine = await ui(page).stage.boundingBox();
  await there.mouse.move(300, 300);
  await there.keyboard.down('Control');
  await there.mouse.wheel(0, -100);
  await there.keyboard.up('Control');
  await expect(
    there.getByRole('button', { name: 'Fit on screen' }),
  ).toBeEnabled();
  expect(await ui(page).stage.boundingBox()).toEqual(mine);

  const closed = there.waitForEvent('close');
  await page.reload();
  await closed;
});
