import type { Page } from '@playwright/test';
import { penOn } from '../design/pen';
import { drawnNow } from '../design/three-d';
import { start } from '../engine/agent';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  settle,
  stubPaper,
  test,
  ui,
  wrappedLabels,
} from '../fixtures';
import { expectFingerSized } from '../polish';
import { retouched } from '../retouch/retouch';
import { openValues } from '../screens/column';
import { hand } from '../selection/area-finger';
import { cell, dataNow, sheet, withGraph } from './graph';

/*
 * A graph's sheet and a dimension under a finger, for the tablet's and the
 * phone's tests (docs/build/items/S-59.md).
 */

const isPhone = (page: Page) => (page.viewportSize()?.width ?? 0) < 640;

async function open(page: Page, path = '/') {
  await stubPaper(page);
  await start(page, path);
  await penOn(page, null);
}

export function measuredByFinger() {
  test('a cell is tapped and typed in, and the sheet opened large', async ({
    page,
  }) => {
    await open(page);
    await withGraph(page);
    const { on } = await hand(page);
    await openValues(page);
    await sheet(page).scrollIntoViewIfNeeded();
    await expectFingerSized({
      cells: sheet(page).locator('[data-cell^="0:"]'),
      kinds: ui(page).column.locator('[data-graph-type]'),
    });
    await on(cell(page, 0, 0));
    await page.keyboard.type('44');
    await expect.poll(async () => (await dataNow(page))[1][1]).toBe('44');
    await on(ui(page).column.locator('[data-sheet-large]'));
    const large = page.getByRole('dialog', { name: 'Graph data' });
    await expect(large).toBeVisible();
    await expect(large.locator('[data-cell="0:0"]')).toHaveValue('44');
  });

  test('a finger measures a length', async ({ page }) => {
    await open(page);
    await page.keyboard.press('Shift+D');
    const { drag } = await hand(page);
    await drag([
      [150, 200],
      [450, 200],
    ]);
    await expect
      .poll(async () =>
        (await retouched(page)).map(({ kind }) => kind).includes('dimension'),
      )
      .toBe(true);
    await expectFingerSized({ ends: page.locator('[data-line-end]') });
  });

  test('in Korean every word of both stands in one line', async ({ page }) => {
    await open(page, '/ko');
    await withGraph(page);
    await openValues(page);
    await sheet(page).scrollIntoViewIfNeeded();
    const see = async (what: string) => {
      await drawnNow(page);
      await expectNoHorizontalOverflow(page);
      await expectNoCutText(page, what);
      expect(await wrappedLabels(page), what).toEqual([]);
    };
    await see('graph');
    const { on, drag } = await hand(page);
    await on(ui(page).column.locator('[data-sheet-large]'));
    await settle(page);
    await see('large');
    await page.keyboard.press('Escape');
    await settle(page);
    if (isPhone(page)) await page.keyboard.press('Escape');
    await page.keyboard.press('Shift+D');
    await settle(page);
    await drag([
      [150, 100],
      [450, 100],
    ]);
    if (isPhone(page)) {
      await on(page.getByRole('button', { name: '옵션', exact: true }));
      await settle(page);
    }
    await see('dimension');
  });
}
