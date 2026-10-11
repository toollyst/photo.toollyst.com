import type { Locator, Page } from '@playwright/test';

import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  openWithPicker,
  photo,
  test,
  ui,
} from './fixtures';
import { buildSamples, serveSamples } from './samples';

/*
 * The editor on a phone (designs 4xx-M): everything for the hand under the
 * photo. The dock across the screen, the layers as a strip over it, the
 * selection's bar over that, and sheets from the bottom for Add, Export,
 * ⋯, All settings and the layers.
 */

/** Where an element is, failing when it is not on the page. */
async function boxOf(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error('not on the page');
  return box;
}

/** Fails when an element pokes out past either side of the screen. */
async function expectAcross(page: Page, locator: Locator) {
  const box = await boxOf(locator);
  const width = page.viewportSize()?.width ?? 0;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(width + 0.5);
}

/** A sheet from the bottom, by its name. */
const sheet = (page: Page, name: string) => page.getByRole('dialog', { name });

test.describe('a photo open', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await openWithPicker(page, [photo('photo.png', 640, 800)]);
  });

  test('the dock, the layer strip and the top bar fit a phone', async ({
    page,
  }) => {
    const { dock, topBar, layers, editor } = ui(page);
    await expectAcross(page, dock);
    // A finger has no hand tool and no zoom bar: two fingers move the view.
    await expect(dock.getByRole('button', { name: 'Hand tool' })).toBeHidden();
    await expect(editor.getByRole('toolbar', { name: 'Zoom' })).toBeHidden();
    // The photo's name is over the photo, not on the bar.
    await expect(topBar.getByRole('heading', { level: 1 })).toBeHidden();
    await expect(topBar.getByRole('button', { name: 'Export' })).toBeVisible();
    // The layers: a strip right over the dock.
    const strip = await boxOf(layers);
    const under = await boxOf(dock);
    expect(strip.y + strip.height).toBeLessThanOrEqual(under.y);
    await expect(layers.getByRole('listitem')).toHaveCount(1);
    await expectNoHorizontalOverflow(page);
    await expectNoCutText(page, 'the editor on a phone');
  });

  test('the selection’s bar is under the photo, over the strip, as wide as the screen', async ({
    page,
  }) => {
    const { dock, selectionBar, stage, layers } = ui(page);
    await dock.getByRole('button', { name: 'Text' }).click();
    await expect(selectionBar).toHaveAttribute('data-bar', 'text');
    await expect(layers.getByRole('listitem')).toHaveCount(2);
    const bar = await boxOf(selectionBar);
    const picture = await boxOf(stage);
    const strip = await boxOf(layers);
    expect(bar.y).toBeGreaterThanOrEqual(picture.y + picture.height - 1);
    expect(bar.y + bar.height).toBeLessThanOrEqual(strip.y);
    await expectAcross(page, selectionBar);
    await selectionBar
      .getByRole('textbox', { name: 'Text' })
      .fill('Hello there');
    await expect(layers.getByRole('button', { name: 'Text' })).toBeVisible();
    await expectNoHorizontalOverflow(page);
  });

  test('Looks, Adjust and Crop rise over the dock and stay on the screen', async ({
    page,
  }) => {
    const { dock } = ui(page);
    for (const name of ['Looks', 'Adjust', 'Crop']) {
      await dock.getByRole('button', { name, exact: true }).click();
      const pop = page.getByRole('dialog', { name });
      await expect(pop).toBeVisible();
      // Once it has risen into place.
      await pop.evaluate((el) =>
        Promise.allSettled(el.getAnimations().map((each) => each.finished)),
      );
      await expectAcross(page, pop);
      // Its point is over its own icon, wherever the popover moved to fit.
      const icon = await boxOf(dock.getByRole('button', { name, exact: true }));
      const point = await boxOf(pop.locator('svg[aria-hidden="true"]').last());
      expect(
        Math.abs(point.x + point.width / 2 - (icon.x + icon.width / 2)),
      ).toBeLessThan(4);
      await expectNoHorizontalOverflow(page);
      await dock.getByRole('button', { name, exact: true }).click();
      await expect(pop).toBeHidden();
    }
  });

  test('Add is a sheet from the bottom, a tap puts one on the photo', async ({
    page,
  }) => {
    const { dock, layers } = ui(page);
    await dock.getByRole('button', { name: 'Add', exact: true }).click();
    const add = sheet(page, 'Add');
    await expect(add).toBeVisible();
    await expectAcross(page, add);
    await expectNoCutText(page, 'Add on a phone');
    await add.getByRole('button', { name: /Big title/ }).click();
    await expect(add).toBeHidden();
    await expect(layers.getByRole('listitem')).toHaveCount(2);
  });

  test('Export is a sheet from the bottom', async ({ page }) => {
    const { topBar } = ui(page);
    await topBar.getByRole('button', { name: 'Export' }).click();
    const panel = sheet(page, 'Export');
    await expect(panel).toBeVisible();
    await expect(panel.getByRole('radio', { name: /JPEG/ })).toBeChecked();
    await expect(panel.getByRole('button', { name: 'Save…' })).toBeVisible();
    await expectAcross(page, panel);
    await expectNoCutText(page, 'Export on a phone');
    await panel.getByRole('button', { name: 'Done' }).click();
    await expect(panel).toBeHidden();
  });

  test('the layers open in a sheet with what the selected one can do', async ({
    page,
  }) => {
    const { dock, layers } = ui(page);
    await dock.getByRole('button', { name: 'Text' }).click();
    await layers.getByRole('button', { name: 'Show layer names' }).click();
    const list = sheet(page, 'Layers');
    await expect(list).toBeVisible();
    await expect(list.getByRole('listitem')).toHaveCount(2);
    await expectNoCutText(page, 'the layers on a phone');
    await list.getByRole('button', { name: 'Duplicate' }).click();
    await expect(list.getByRole('listitem')).toHaveCount(3);
    await list.getByRole('button', { name: 'Delete' }).click();
    await expect(list.getByRole('listitem')).toHaveCount(2);
    await list.getByRole('button', { name: 'Done' }).click();
    await expect(list).toBeHidden();
    await expect(layers.getByRole('listitem')).toHaveCount(2);
  });

  test('⋯ is a sheet: line up, order, delete, and every setting', async ({
    page,
  }) => {
    const { dock, selectionBar } = ui(page);
    await dock.getByRole('button', { name: 'Text' }).click();
    await selectionBar.getByRole('button', { name: 'More' }).click();
    const more = sheet(page, 'More');
    await expect(more).toBeVisible();
    await expect(
      more.getByRole('region', { name: 'Align on the photo' }),
    ).toBeVisible();
    await expectNoCutText(page, '⋯ on a phone');
    await more.getByRole('button', { name: 'All settings' }).click();
    await expect(more).toBeHidden();
    const settings = sheet(page, 'Text');
    await expect(settings).toBeVisible();
    await expectAcross(page, settings);
    await settings.getByRole('button', { name: 'Done' }).click();
    await expect(settings).toBeHidden();
    await selectionBar.getByRole('button', { name: 'More' }).click();
    await sheet(page, 'More').getByRole('button', { name: 'Delete' }).click();
    await expect(selectionBar).not.toHaveAttribute('data-bar', 'text');
  });

  test('a double tap fits a zoomed photo again', async ({ page }) => {
    const { editor, stage } = ui(page);
    const view = editor.locator('[data-zoom]');
    const fitted = await view.getAttribute('data-zoom');
    await page.keyboard.press('ControlOrMeta+=');
    await expect(view).not.toHaveAttribute('data-zoom', fitted ?? '');
    const box = await boxOf(stage);
    const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    // Two taps in quick succession; again if a busy machine spaced them out.
    await expect(async () => {
      await page.touchscreen.tap(at.x, at.y);
      await page.touchscreen.tap(at.x, at.y);
      await expect(view).toHaveAttribute('data-zoom', fitted ?? '', {
        timeout: 1000,
      });
    }).toPass();
  });
});

test.describe('a sample', () => {
  let files: Awaited<ReturnType<typeof buildSamples>>;

  test.beforeAll(async ({ browser }, info) => {
    files = await buildSamples(browser, String(info.project.use.baseURL));
  });

  test.beforeEach(async ({ page }) => {
    await serveSamples(page, [
      { id: 'beach-poster', name: 'Beach poster', made: 'ai', file: files.ai },
    ]);
    await page.goto('/');
  });

  test('its card and its replay fit a phone', async ({ page }) => {
    const { samples, editor, dock } = ui(page);
    await samples.getByRole('button', { name: /Beach poster/ }).click();
    await expect(editor).toBeVisible({ timeout: 15_000 });
    const card = editor.getByLabel('Sample', { exact: true });
    await expect(card).toBeVisible();
    await expectAcross(page, card);
    // Out of the hand's way: the dock stays in reach.
    expect((await boxOf(card)).y).toBeLessThan((await boxOf(dock)).y);
    await expectNoCutText(page, 'a sample on a phone');
    await card.getByRole('button', { name: 'Watch how it was made' }).click();
    const replay = editor.getByRole('group', { name: 'Replay' });
    await expect(replay).toBeVisible();
    await expectAcross(page, replay);
    await expectNoHorizontalOverflow(page);
    await expectNoCutText(page, 'a replay on a phone');
  });
});
