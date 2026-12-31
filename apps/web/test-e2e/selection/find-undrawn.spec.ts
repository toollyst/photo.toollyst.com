import type { Page } from '@playwright/test';
import { addLayer, call } from '../engine/agent';
import { standInDownloads } from '../files/found-downloads';
import { expect, test, ui } from '../fixtures';
import { blank, onScreen, pull } from './area-draw';
import {
  expectTitle,
  finder,
  modelsCard,
  openThings,
  THINGS_SIZE,
  takeFinder,
} from './find';
import {
  edgeOf,
  edgeThere,
  maskOf,
  selectArea,
  selectedNow,
} from './selection';

/*
 * What is selected and has no line round it (docs/build/items/S-21.md):
 * why, in the column, and what brings the line back. A model is never
 * downloaded only to show one.
 */

const MOD = process.platform === 'darwin' ? 'Meta' : 'Control';
const size = (page: Page) => ui(page).column.locator('[data-area-size]');
const failedCard = (page: Page) =>
  ui(page).editor.locator('[data-failed-card]');
const noLine = (page: Page) =>
  expect(edgeOf(page)).toHaveAttribute('data-selection-edge', 'none');

test.describe('on a disk', () => {
  test.use({ diskProfile: true });

  test('a work with a sky selected, opened where its model is not: said, and shown once it is downloaded', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    const downloads = await standInDownloads(page);
    await openThings(page, { items: [] });
    // Of its own, so the work has all it needs to open again.
    await blank(page, ...THINGS_SIZE);
    await selectArea(page, { kind: 'sky' });
    await expect(size(page)).toContainText('is not on this device');
    // Kept once it rests, then the address opens it again.
    await page.waitForTimeout(1500);
    await page.reload();
    await page.waitForFunction(() => '__photoE2E' in window);
    await expect(ui(page).stage).toBeVisible();
    await expectTitle(page, 'Sky');
    await expect(size(page)).toContainText('167.8 MB');
    await noLine(page);
    await page.waitForTimeout(500);
    expect(await downloads.asked()).toBe(0);
    await size(page)
      .getByRole('button', { name: 'Download and show it' })
      .click();
    await downloads.come(1);
    await edgeThere(page);
    await expect(size(page)).toHaveAttribute('data-area-size', '0 0 600 200');
    await expect(modelsCard(page)).toHaveCount(0);
  });
});

test('a model that fails is said, and not a word of it is left once it works: by Try again, or selected anew', async ({
  page,
}) => {
  const models = await openThings(page, { fail: ['sky'] });
  await page.keyboard.press('m');
  await pull(page, [
    await onScreen(page, THINGS_SIZE, [300, 20]),
    await onScreen(page, THINGS_SIZE, [340, 50]),
  ]);
  await edgeThere(page);
  // By hand: nothing changes, and it can be tried again.
  await finder(page, 'sky').click();
  await expect(failedCard(page)).toContainText('couldn’t be found');
  expect((await selectedNow(page))?.shapes).toBe('rect');
  await failedCard(page).getByRole('button', { name: 'Close' }).click();
  await expect(failedCard(page)).toHaveCount(0);

  // By an agent, in place of a rectangle: neither its line nor its size stays.
  await selectArea(page, { kind: 'sky' });
  await expect(failedCard(page)).toContainText('no line shows round it');
  await noLine(page);
  await expect(size(page)).toHaveAttribute('data-area-size', '');
  models.failing([]);
  await failedCard(page).getByRole('button', { name: 'Try again' }).click();
  await edgeThere(page);
  await expect(failedCard(page)).toHaveCount(0);
  await expect(size(page)).toHaveAttribute('data-area-size', '0 0 600 200');

  // Failed, let go, and selected again when it works.
  models.failing(['depth']);
  await selectArea(page, { kind: 'depth', xy: [0, 40], tolerance: 0 });
  await expect(failedCard(page)).toBeVisible();
  await page.keyboard.press(`${MOD}+d`);
  await expect(failedCard(page)).toHaveCount(0);
  models.failing([]);
  await selectArea(page, { kind: 'depth', xy: [0, 40], tolerance: 0 });
  await edgeThere(page);
  await expect(failedCard(page)).toHaveCount(0);

  // By hand it goes on by Try again too.
  models.failing(['encoder']);
  await takeFinder(page, 'select-object');
  await page.waitForTimeout(500);
  models.failing([]);
});

test('what was selected by a layer that is gone is said so', async ({
  page,
}) => {
  await openThings(page);
  const { stepId } = (await addLayer(page, 'layer:shape', {
    shape: 'ellipse',
    placement: { x: 0.2, y: 0.2, width: 0.4, height: 0.4, rotation: 0 },
  })) as { stepId: string };
  await selectArea(page, { kind: 'layer', layerId: stepId });
  await edgeThere(page);
  expect((await maskOf(page))?.box?.[0]).toBeGreaterThan(100);
  await call(page, 'remove', { photoId: null, id: stepId });
  await page.keyboard.press('m');
  await expect(size(page)).toContainText('What it was selected by is gone');
  await noLine(page);
});
