import type { Locator, Page } from '@playwright/test';

import { call, exported, pasteFile, undo } from '../engine/agent';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  settle,
  test,
  ui,
} from '../fixtures';
import { steps } from '../screens/add-sheet';
import { onPhoto, openValues } from '../screens/column';
import { fitPart, openField } from './cut-out';

/*
 * How tall a picture put on a photo is for real where it stands
 * (docs/build/items/A-10.md): the horizon found, or put by hand, its height
 * read by it and set in meters, never by itself.
 */

/** What of the picture is drawn, of its box: its head's top and its feet. */
const DRAWN = { top: 10 / 300, foot: 292 / 300 };
/** How tall it stands in a box, the horizon and the camera there. */
const tallIn = (
  { y, height }: { y: number; height: number },
  horizon: number,
  camera = 1.6,
) =>
  (camera * height * (DRAWN.foot - DRAWN.top)) /
  (y + height * DRAWN.foot - horizon);

const boxOf = async (page: Page) =>
  (await steps(page)).find(({ toolId }) => toolId === 'layer:image')?.values
    ?.placement as { x: number; y: number; width: number; height: number };
const footOf = ({ y, height }: { y: number; height: number }) =>
  y + height * DRAWN.foot;

const heightIn = (part: Locator) =>
  part.getByLabel('Height in meters', { exact: true });
const read = async (part: Locator) => Number(await heightIn(part).inputValue());

/** Opens the real size of the picture selected. */
async function measured(page: Page) {
  const part = (await fitPart(page)).locator('[data-real-size]');
  await part.getByRole('button', { name: 'Measure' }).click();
  return part;
}

const line = (page: Page) => page.locator('[data-horizon]');
const handle = (page: Page) =>
  ui(page).editor.getByRole('button', { name: /^Horizon/ });
/** How far down the photo the line is, 0–1. */
const lineAt = (page: Page) =>
  line(page).evaluate(
    (it) => Number.parseFloat((it as HTMLElement).style.top) / 100,
  );

test('its height is read off the horizon that is found, and set in meters with its feet where they are, one undo', async ({
  page,
}) => {
  await openField(page);
  const part = await measured(page);
  await expect(line(page)).toBeVisible();
  expect(Math.abs((await lineAt(page)) - 0.4)).toBeLessThan(0.03);
  await expect(part.getByLabel('Camera height in meters')).toHaveValue('1.6');
  await expect.poll(() => read(part)).toBeGreaterThan(0);
  const was = await boxOf(page);
  expect(await read(part)).toBeCloseTo(tallIn(was, 0.4), 1);
  await expectNoCutText(page);
  await expectNoHorizontalOverflow(page);

  const horizon = await lineAt(page);
  for (const [typed, meters] of [
    ['0.9', 0.9],
    ['2.4', 2.4],
    ["5'7", 1.7],
    ['170 cm', 1.7],
  ] as const) {
    await heightIn(part).fill(typed);
    await heightIn(part).press('Enter');
    await expect.poll(() => read(part)).toBeCloseTo(meters, 1);
    const now = await boxOf(page);
    expect(Math.abs(tallIn(now, horizon) / meters - 1)).toBeLessThan(0.05);
    expect(footOf(now)).toBeCloseTo(footOf(was), 2);
  }

  await undo(page);
  await undo(page);
  await undo(page);
  expect(await boxOf(page)).toEqual(was);
  await part.getByRole('button', { name: 'Done' }).click();
  await expect(line(page)).toHaveCount(0);
});

test('the horizon is dragged where it is, by hand or by keys, its height read anew at once, one undo a drag', async ({
  page,
}) => {
  await openField(page);
  const part = await measured(page);
  await expect(handle(page)).toBeVisible();
  await expect.poll(() => read(part)).toBeGreaterThan(0);
  const was = await boxOf(page);

  const found = await lineAt(page);
  const from = await handle(page).boundingBox();
  if (!from) throw new Error('no handle');
  const to = await onPhoto(page, 0.9, 0.2);
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 8 });
  await page.mouse.up();
  expect(Math.abs((await lineAt(page)) - 0.2)).toBeLessThan(0.02);
  await expect.poll(() => read(part)).toBeCloseTo(tallIn(was, 0.2), 1);
  // Only its size is read: the picture is as it was.
  expect(await boxOf(page)).toEqual(was);
  await undo(page);
  expect(await lineAt(page)).toBeCloseTo(found, 3);

  await handle(page).focus();
  await page.keyboard.press('ArrowUp');
  await expect.poll(() => lineAt(page)).toBeCloseTo(found - 0.01, 3);

  // Taken from a drone.
  const camera = part.getByLabel('Camera height in meters');
  await camera.fill('16');
  await camera.press('Enter');
  await expect
    .poll(() => read(part))
    .toBeCloseTo(tallIn(was, await lineAt(page), 16), 0);
});

test('moved, it keeps its size and says how tall it is there now; a press makes it as tall as it was said to be', async ({
  page,
}) => {
  const { stepId } = await openField(page);
  const part = await measured(page);
  await expect.poll(() => read(part)).toBeGreaterThan(0);
  await heightIn(part).fill('1.7');
  await heightIn(part).press('Enter');
  await expect.poll(() => read(part)).toBe(1.7);
  const back = part.getByRole('button', { name: 'Back to 1.7 m' });
  await expect(back).toHaveCount(0);

  const near = await boxOf(page);
  await call(page, 'transform', {
    photoId: null,
    ids: [stepId],
    to: null,
    by: [-0.1, -0.2],
    scale: null,
    rotate: null,
  });
  // Farther away it is as large on the photo, and so a giant.
  await expect.poll(() => read(part)).toBeGreaterThan(2.5);
  expect((await boxOf(page)).height).toBeCloseTo(near.height, 6);
  await back.click();
  await expect.poll(() => read(part)).toBe(1.7);
  const far = await boxOf(page);
  expect(far.height).toBeLessThan(near.height * 0.7);
  expect(footOf(far)).toBeCloseTo(footOf(near) - 0.2, 2);
  await expect(back).toHaveCount(0);
});

test('above the horizon there is no telling, which is said', async ({
  page,
}) => {
  const { stepId } = await openField(page);
  const part = await measured(page);
  await expect.poll(() => read(part)).toBeGreaterThan(0);
  await call(page, 'transform', {
    photoId: null,
    ids: [stepId],
    to: null,
    by: [0, -0.5],
    scale: null,
    rotate: null,
  });
  await expect(part).toContainText('It stands above the horizon');
  await expect(heightIn(part)).toBeDisabled();
});

test('where no ground is seen it says so, its horizon put to be dragged', async ({
  page,
}) => {
  await openField(page, { horizon: null });
  const part = await measured(page);
  await expect(page.getByText('No ground was found')).toBeVisible();
  expect(await lineAt(page)).toBeCloseTo(0.45, 2);
  await expect.poll(() => read(part)).toBeGreaterThan(0);
  await part.getByRole('button', { name: 'Find the horizon again' }).click();
  await expect(handle(page)).toBeVisible();
});

test('without its model it waits for it, or is put by hand', async ({
  page,
}) => {
  await openField(page, { hasModel: false });
  const part = await measured(page);
  await expect(part).toContainText('A model finds the ground.');
  await expect(line(page)).toHaveCount(0);
  await part.getByRole('button', { name: 'Put it by hand' }).click();
  await expect(line(page)).toBeVisible();
  await expect(part).not.toContainText('A model finds the ground.');
  await expect
    .poll(() => read(part))
    .toBeCloseTo(tallIn(await boxOf(page), 0.45), 1);
});

test('a crop takes the horizon with it, and the project keeps it', async ({
  page,
}) => {
  const { stepId } = await openField(page);
  const part = await measured(page);
  await expect.poll(() => read(part)).toBeGreaterThan(0);
  const horizon = await lineAt(page);
  const tall = await read(part);
  await call(page, 'add_layer', {
    photoId: null,
    toolId: 'layer:crop',
    values: { area: { x: 0.1, y: 0.2, width: 0.8, height: 0.8 } },
    layerId: null,
  });
  await call(page, 'select', { photoId: null, id: stepId, same: null });
  await settle(page);
  expect(await lineAt(page)).toBeCloseTo((horizon - 0.2) / 0.8, 2);
  await expect.poll(() => read(part)).toBeCloseTo(tall, 1);

  const { bytes } = await exported(page, { format: 'project' });
  await pasteFile(page, {
    name: 'again.toollyst',
    mimeType: '',
    buffer: bytes,
  });
  await settle(page);
  const picture = (await steps(page)).find(
    ({ toolId }) => toolId === 'layer:image',
  );
  await call(page, 'select', {
    photoId: null,
    id: picture?.stepId,
    same: null,
  });
  await openValues(page);
  // Still open: it is the same layer.
  const again = (await fitPart(page)).locator('[data-real-size]');
  expect(await lineAt(page)).toBeCloseTo((horizon - 0.2) / 0.8, 2);
  await expect.poll(() => read(again)).toBeCloseTo(tall, 1);
});

test('locked, it stays as it is', async ({ page }) => {
  const { layerId } = await openField(page);
  const part = await measured(page);
  await expect.poll(() => read(part)).toBeGreaterThan(0);
  const was = await boxOf(page);
  await call(page, 'layer', {
    photoId: null,
    id: layerId,
    action: 'lock',
    with: null,
    name: null,
  });
  await heightIn(part).fill('3');
  await heightIn(part).press('Enter');
  await expect.poll(() => read(part)).not.toBe(3);
  expect(await boxOf(page)).toEqual(was);
});
