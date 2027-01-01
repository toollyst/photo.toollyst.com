import type { Locator, Page } from '@playwright/test';
import {
  callTool,
  expect,
  openWithPicker,
  settle,
  stubPaper,
  test,
  ui,
} from '../fixtures';
import { openAdd, scene, steps, toolIds } from './add-sheet';
import { closeValues, onPhoto, openValues, put } from './column';

/*
 * What one line of a registry gives (docs/build/items/S-01.md): a tool, a
 * feature that asks for something first and a thing's own part, registered
 * by the test build alone (`test-parts.tsx`), in the column and on a phone.
 */

/** A slider by its name, which its group has. */
const slider = (part: Locator, name: string) =>
  part.getByRole('group', { name }).getByRole('slider');

const undo = (page: Page) => page.keyboard.press('ControlOrMeta+z');

export function everyRegistered(where: string, { phone }: { phone: boolean }) {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() =>
      Object.assign(globalThis, { __photoTestParts: true }),
    );
    await stubPaper(page);
    await page.goto('/');
    await openWithPicker(page, [scene(640, 400)]);
  });

  test(`one more tool has its tile, key, row in Settings, options, and is called off, ${where}`, async ({
    page,
  }) => {
    const { dock, column, topBar, selectionBar } = ui(page);
    const tile = dock.getByRole('button', { name: 'Test tool' });
    const stage = page.getByRole('button', { name: 'Test stage' });
    const pieces = (count: number) =>
      expect(stage).toHaveAttribute('data-pieces', String(count));

    // Its key gives its group's tile to it; then its tile.
    await page.keyboard.press('y');
    await expect(tile).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('y');
    await expect(stage).toHaveCount(0);
    await tile.click();
    await expect(tile).toHaveAttribute('aria-pressed', 'true');
    // Its options show with no more said: in the column, or a phone's sheet.
    await expect(selectionBar).toHaveAttribute('data-bar', 'test');
    const option = slider(column, 'Test option');
    await expect(option).toBeVisible();
    await expect(column.getByRole('heading', { level: 2 })).toHaveText(
      /^Test tool/,
    );
    await option.focus();
    await page.keyboard.press('ArrowRight');
    await expect(option).toHaveValue('11');
    await page.keyboard.press('y');
    await expect(stage).toHaveCount(0);

    // What waits is taken back by Undo, dropped by Escape, then the tool.
    await page.keyboard.press('y');
    await settle(page);
    const at = await onPhoto(page, 0.5, 0.5);
    for (const count of [1, 2]) {
      await page.mouse.click(at.x, at.y);
      await pieces(count);
    }
    await undo(page);
    await pieces(1);
    await page.keyboard.press('Escape');
    await pieces(0);
    await page.keyboard.press('Escape');
    await expect(stage).toHaveCount(0);
    expect(await toolIds(page)).toEqual([]);

    // Enter finishes it, one undo.
    await page.keyboard.press('y');
    await settle(page);
    await page.mouse.click(at.x, at.y);
    await pieces(1);
    // On the photo, not on the button it was pressed with.
    await page.evaluate(() => (document.activeElement as HTMLElement).blur());
    await page.keyboard.press('Enter');
    await expect(stage).toHaveCount(0);
    await expect.poll(() => toolIds(page)).toEqual(['layer:vignette']);
    await undo(page);
    await expect.poll(() => toolIds(page)).toEqual([]);

    // Among all there is, at the top, in the order of the tiles.
    await openValues(page);
    await column.getByRole('button', { name: 'All features' }).click();
    const listed = column.locator('[data-tool]');
    expect(
      await listed.evaluateAll((all) =>
        all.map((each) => each.getAttribute('data-tool')),
      ),
    ).toEqual([
      'select',
      'hand',
      'brush',
      'history-brush',
      'pattern-brush',
      'pen',
      'curvature',
      'pencil',
      'path-eraser',
      'line-width',
      'gradient',
      'paint-bucket',
      'symbol-sprayer',
      'shape-builder',
      'shapes',
      'line-shapes',
      'text',
      'photo-text',
      'dimension',
      'measure',
      'count',
      'color-samples',
      'test',
      'select-rect',
      'select-ellipse',
      'select-lasso',
      'select-polygon',
      'magnetic-lasso',
      'quick-selection',
      'select-people',
      'select-object',
      'select-color',
      'depth-range',
      'refine-edge',
      'transform-area',
      'erase',
      'heal',
      'blemishes',
      'dust',
      'clone',
      'patch',
      'rub',
      'dodge',
      'red-eye',
      'liquify',
      'faces',
      'bodies',
      'pins',
      'planes',
      'perspective-grid',
      'crop',
      'perspective-crop',
      'artboard',
      'slice',
      'white-balance',
      'curve-pick',
      'color-pull',
      'point-pick',
      'perspective-lines',
      'profiles',
      'luts',
      'turn-view',
    ]);
    await expect(column.getByRole('heading', { level: 3 }).first()).toHaveText(
      'Tools',
    );
    await column.locator('[data-tool="test"]').click();
    await expect(stage).toBeVisible();
    await page.keyboard.press('Escape');

    await topBar.getByRole('button', { name: 'Settings' }).click();
    const settings = page.getByRole('dialog', { name: 'Settings' });
    await settings.getByRole('tab', { name: /^Keys/ }).click();
    await expect(settings.getByText('Test tool')).toBeVisible();
  });

  test(`one that asks for something first: Back and Escape leave the photo, Apply is one undo, ${where}`, async ({
    page,
  }) => {
    const { column } = ui(page);
    const title = column.getByRole('heading', { level: 2 });
    const size = async () => {
      const { data } = await callTool(page, 'list_photos', {}, 'ask');
      return (data.photos as unknown[])[0];
    };
    const first = await size();
    const open = async () => {
      await openValues(page);
      await column.locator('[data-feature="canvas-size"]').click();
      await expect(title).toHaveText(/^Canvas size/);
      const width = slider(column, 'Test width');
      await width.focus();
      await page.keyboard.press('End');
      await expect(width).toHaveValue('2000');
    };

    await open();
    expect(await toolIds(page)).toEqual([]);
    await column.getByRole('button', { name: 'Back' }).click();
    await expect(title).toHaveText('Photo');
    await open();
    await page.keyboard.press('Escape');
    await expect(title).toHaveText('Photo');
    // A tool in hand, and it is gone for good.
    await open();
    await page.keyboard.press('b');
    await expect(ui(page).selectionBar).toHaveAttribute('data-bar', 'brush');
    await page.keyboard.press('Escape');
    await openValues(page);
    await expect(title).toHaveText('Photo');
    expect(await toolIds(page)).toEqual([]);
    expect(await size()).toEqual(first);

    await open();
    await column.getByRole('button', { name: 'Apply' }).click();
    await expect(title).toHaveText('Photo');
    await expect.poll(async () => (await toolIds(page)).length).toBe(1);
    await undo(page);
    await expect.poll(() => toolIds(page)).toEqual([]);
    expect(await size()).toEqual(first);
  });

  test(`a part of its own stands first, its value there once, ${where}`, async ({
    page,
  }) => {
    const { column } = ui(page);
    if (phone) {
      // Put on by hand it shows at once; by an agent, from the row.
      const add = await openAdd(page);
      await add.getByRole('combobox').fill('vignette');
      await add.getByRole('option', { name: 'Vignette' }).click();
      await expect(column).toBeVisible();
      await closeValues(page);
    } else await put(page, 'layer:vignette');
    await openValues(page);
    const own = slider(column, 'Test part');
    await expect(own).toBeVisible();
    await expect(
      column.getByRole('spinbutton', { name: 'Amount', exact: true }),
    ).toHaveCount(0);
    await own.focus();
    await page.keyboard.press('Home');
    await expect
      .poll(async () => (await steps(page))[0]?.values?.amount)
      .toBe(-100);
  });
}
