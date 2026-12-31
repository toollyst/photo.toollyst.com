import type { Page } from '@playwright/test';
import { addLayer, box, newCanvas, start } from '../engine/agent';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  settle,
  test,
  ui,
} from '../fixtures';
import { expectFingerSized } from '../polish';
import { openValues } from '../screens/column';
import { pasteText, rename, saveComp, selectBand } from './versions';

/** The photo itself picked with a finger, and one of its features opened. */
async function tapFeature(page: Page, id: string) {
  const { stage, column } = ui(page);
  if (!(await column.isVisible())) {
    const at = await stage.boundingBox();
    if (!at) throw new Error('no photo');
    await page.touchscreen.tap(at.x + at.width * 0.95, at.y + at.height * 0.05);
  }
  await openValues(page);
  await column.getByRole('button', { name: 'All features' }).tap();
  await column.locator(`[data-feature="${id}"]`).tap();
}

/** The versions of a photo with a finger: its comps, its saved selections and its sheet, all in reach and nothing cut. */
export function versionsWithFinger() {
  test.beforeEach(async ({ page }) => {
    await start(page);
    await newCanvas(page, 400, 200, '#ffffff', 'Card');
    const title = await addLayer(page, 'layer:text', {
      text: 'Hello',
      position: 'free',
      placement: box(0.1, 0.4, 0.4, 0.2),
    });
    await rename(page, title.layerId, 'Title');
    await page.keyboard.press('Escape');
    await settle(page);
  });

  test('a comp is kept, and another brought back at a tap', async ({
    page,
  }) => {
    await saveComp(page, 'First', 'The one for the shop, as they asked for it');
    await tapFeature(page, 'layer-comps');
    const comps = ui(page).column.getByRole('region', { name: 'Layer comps' });
    await comps.getByRole('button', { name: 'Keep as it is now' }).tap();
    // Typed once it is there to be typed in, not as keys of the editor.
    await expect(comps.getByRole('textbox', { name: 'Name' })).toBeFocused();
    await page.keyboard.type('Second');
    await page.keyboard.press('Enter');
    await expect(comps.locator('[data-comp]')).toHaveCount(2);
    const first = comps.locator('[data-comp]').first();
    await first.getByRole('button').first().tap();
    await expect(first.getByRole('button').first()).toHaveAttribute(
      'aria-current',
      'true',
    );
    await expectFingerSized({
      row: first.getByRole('button').first(),
      more: first.getByRole('button', { name: 'More about First' }),
      next: comps.getByRole('button', { name: 'The next one' }),
    });
    await expectNoHorizontalOverflow(page);
    await expectNoCutText(page, 'the comps');
  });

  test('a selection is kept, and others by the photo’s light', async ({
    page,
  }) => {
    await selectBand(page, 0, 0.5);
    await openValues(page);
    await ui(page).column.locator('[data-feature="save-selection"]').tap();
    const saved = ui(page).column.getByRole('region', {
      name: 'Saved selections',
    });
    await expect(saved.locator('[data-saved]')).toHaveCount(1);
    await saved.getByRole('button', { name: 'Mix two into one' }).tap();
    await expectFingerSized({
      light: saved.getByRole('button', { name: 'How light it is' }),
      mix: saved.getByRole('combobox', { name: 'How they are mixed' }),
      select: saved.getByRole('button', { name: 'Select it' }),
    });
    await expectNoHorizontalOverflow(page);
    await expectNoCutText(page, 'the saved selections');
  });

  test('a sheet is pasted, its rows looked at and a cell written', async ({
    page,
  }) => {
    await tapFeature(page, 'data-sets');
    const sheet = page.locator('[data-sheet]');
    await expect(sheet).toBeVisible();
    await expectNoCutText(page, 'no sheet yet');
    await pasteText(page, 'file\tTitle\nseoul\tSeoul\nbusan\tBusan');
    await expect(sheet.locator('[data-sheet-says]')).toHaveText(
      'Every row has what it says',
    );
    const second = sheet.locator('[data-row="2"]');
    const cell = second.getByRole('button', { name: /^Title/ });
    await cell.tap();
    await expect(sheet.locator('[data-row-picture]')).toContainText('busan');
    await cell.tap();
    await page.keyboard.type('Pusan');
    await page.keyboard.press('Enter');
    await expect(cell).toHaveText('Pusan');
    await expectFingerSized({
      row: second.getByRole('button').first(),
      goes: sheet.getByRole('combobox', { name: 'Where Title goes' }),
      make: sheet.getByRole('button', { name: 'Make 2 pictures…' }),
    });
    await expectNoHorizontalOverflow(page);
    await expectNoCutText(page, 'the sheet');
  });
}
