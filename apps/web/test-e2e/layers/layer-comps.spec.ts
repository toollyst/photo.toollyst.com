import type { Page } from '@playwright/test';

import {
  addLayer,
  box,
  call,
  colorsAt,
  decode,
  near,
  newCanvas,
  setValues,
  start,
} from '../engine/agent';
import { expect, expectNoCutText, settle, test, ui } from '../fixtures';
import {
  column,
  exportAll,
  openFeature,
  picturesIn,
  rename,
  saveComp,
  selectPhoto,
} from '../text/versions';

/* Versions of a design kept by name (docs/build/items/S-72.md): seen under the mouse, brought back, and all made into files. */

const RED = [255, 0, 0];
const BLUE = [0, 0, 255];
const GREEN = [0, 255, 0];

/** A white card with a red box on its left half. */
async function card(page: Page, path = '/') {
  await start(page, path);
  await newCanvas(page, 400, 200, '#ffffff', 'Card');
  const { stepId } = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff0000',
    placement: box(0, 0, 0.5, 1),
  });
  return String(stepId);
}

const comps = (page: Page) =>
  column(page).getByRole('region', { name: 'Layer comps' });
const rows = (page: Page) => comps(page).locator('[data-comp]');
const keep = async (page: Page, name: string) => {
  await comps(page).getByRole('button', { name: 'Keep as it is now' }).click();
  const field = comps(page).getByRole('textbox', { name: 'Name' });
  await expect(field).toBeFocused();
  await field.fill(name);
  await page.keyboard.press('Enter');
  await expect(rows(page).filter({ hasText: name })).toHaveCount(1);
};

/** The color the stage shows a quarter from the left, whatever it looks at. */
const seen = async (page: Page) => {
  const base64 = (await ui(page).stage.screenshot()).toString('base64');
  const { pixels } = await decode(page, { base64, mimeType: 'image/png' }, [
    [0.25, 0.5],
  ]);
  return pixels[0];
};

test('three kept, seen under the mouse, brought back one undo each, and each a file', async ({
  page,
}) => {
  const stepId = await card(page);
  await selectPhoto(page);
  await openFeature(page, 'layer-comps');
  await keep(page, 'Red');
  await setValues(page, stepId, null, { 'layer.fill': '#0000ff' });
  await keep(page, 'Blue, left');
  await setValues(page, stepId, null, {
    'layer.placement': box(0.5, 0, 0.5, 1),
  });
  await keep(page, 'Blue, right');
  await settle(page);

  // Seen, and the photo as it is again once the mouse is off it.
  const [red, left, right] = [0, 1, 2].map((i) =>
    rows(page).nth(i).getByRole('button').first(),
  );
  await expect(right).toHaveAttribute('aria-current', 'true');
  await red.hover();
  await expect.poll(async () => near(await seen(page), RED, 8)).toBe(true);
  await page.mouse.move(400, 400);
  await expect.poll(async () => near(await seen(page), RED, 8)).toBe(false);

  await red.click();
  await expect(red).toHaveAttribute('aria-current', 'true');
  await settle(page);
  expect(near((await colorsAt(page, [[0.25, 0.5]]))[0], RED)).toBe(true);
  await comps(page).getByRole('button', { name: 'The next one' }).click();
  await expect(left).toHaveAttribute('aria-current', 'true');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(red).toHaveAttribute('aria-current', 'true');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(right).toHaveAttribute('aria-current', 'true');

  await comps(page).getByRole('button', { name: 'Export all…' }).click();
  const files = await picturesIn(page, await exportAll(page, 3), [
    [0.25, 0.5],
    [0.75, 0.5],
  ]);
  const colors = Object.entries(files).map(([name, { pixels }]) => [
    name.replace(/\.\w+$/, ''),
    pixels.map((pixel) =>
      near(pixel, RED, 8) ? 'red' : near(pixel, BLUE, 8) ? 'blue' : 'white',
    ),
  ]);
  expect(colors).toEqual([
    ['Card-Red', ['red', 'white']],
    ['Card-Blue, left', ['blue', 'white']],
    ['Card-Blue, right', ['white', 'blue']],
  ]);
});

test('what of it comes back is chosen, a layer gone is named, and it is made again from now', async ({
  page,
}) => {
  const stepId = await card(page);
  const green = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#00ff00',
    placement: box(0.5, 0, 0.5, 1),
  });
  await rename(page, green.layerId, 'Badge');
  await selectPhoto(page);
  await openFeature(page, 'layer-comps');
  await keep(page, 'One');
  const one = rows(page).first();
  const menu = (item: string, role: 'menuitem' | 'menuitemcheckbox') =>
    one
      .getByRole('button', { name: 'More about One' })
      .click()
      .then(() => page.getByRole(role, { name: item }).click());

  await menu('Where it is', 'menuitemcheckbox');
  await page.keyboard.press('Escape');
  await expect(one).toContainText('Only: What shows, How it looks');
  await setValues(page, stepId, null, {
    'layer.fill': '#0000ff',
    'layer.placement': box(0.25, 0, 0.25, 1),
  });
  await one.getByRole('button').first().click();
  await settle(page);
  // Its color is back, its place stays.
  const [left, middle] = await colorsAt(page, [
    [0.1, 0.5],
    [0.4, 0.5],
  ]);
  expect(near(left, [255, 255, 255])).toBe(true);
  expect(near(middle, RED)).toBe(true);

  await call(page, 'remove', { photoId: null, id: green.layerId });
  await expect(one).toContainText('No longer there: Badge');
  await menu('Make it as the layers are now', 'menuitem');
  await expect(one).not.toContainText('No longer there');
  await menu('Note', 'menuitem');
  // The menu gives the keyboard over as it closes.
  await expect(page.locator('input:focus')).toBeVisible();
  await page.keyboard.type('For the shop');
  await page.keyboard.press('Enter');
  await expect(one).toContainText('For the shop');
});

test('a crop leaves what a comp keeps on the photo', async ({ page }) => {
  const stepId = await card(page);
  await saveComp(page, 'Left');
  await setValues(page, stepId, null, {
    'layer.fill': '#00ff00',
    'layer.placement': box(0.5, 0, 0.5, 1),
  });
  // The middle half.
  await addLayer(page, 'layer:crop', {
    area: { x: 0.25, y: 0, width: 0.5, height: 1 },
  });
  const [before] = await colorsAt(page, [[0.75, 0.5]]);
  expect(near(before, GREEN)).toBe(true);
  await selectPhoto(page);
  await openFeature(page, 'layer-comps');
  await rows(page).first().getByRole('button').first().click();
  await settle(page);
  const [left, right] = await colorsAt(page, [
    [0.25, 0.5],
    [0.75, 0.5],
  ]);
  expect(near(left, RED)).toBe(true);
  expect(near(right, [255, 255, 255])).toBe(true);
});

test('in Korean nothing of it is cut', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 700 });
  await card(page, '/ko');
  await saveComp(
    page,
    '아주 길고 긴 이름이 붙은 여름 할인 포스터의 첫 번째 안',
    '가게에서 고른 것',
    { position: false },
  );
  await page.keyboard.press('Escape');
  await column(page)
    .getByRole('navigation', { name: '레이어' })
    .getByRole('button', { name: '사진', exact: true })
    .click();
  await column(page).getByRole('button', { name: '모든 기능' }).click();
  await column(page).locator('[data-feature="layer-comps"]').click();
  await expect(column(page).locator('[data-comp]')).toBeVisible();
  await expectNoCutText(page);
});
