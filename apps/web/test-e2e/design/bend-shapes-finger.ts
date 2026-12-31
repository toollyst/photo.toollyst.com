import type { Page } from '@playwright/test';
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
import { sidesOf } from '../retouch/walls';
import { openValues } from '../screens/column';
import { hand } from '../selection/area-finger';
import { penOn } from './pen';
import { boxAt, drawnNow, withRect } from './three-d';

/*
 * A shape bent by pins and by a brush, and laid on a wall, by a finger, for
 * the tablet's and the phone's tests (docs/build/items/S-58.md). The hand's
 * places are of a photo 600 by 400.
 */

const isPhone = (page: Page) => (page.viewportSize()?.width ?? 0) < 640;

async function openShape(page: Page, tool: string, path = '/') {
  await stubPaper(page);
  await start(page, path);
  await penOn(page, null);
  await withRect(page, { placement: boxAt(400, 300, 400, 200) });
  const held = await hand(page);
  await openValues(page);
  const button = ui(page).column.locator(`[data-bend="${tool}"]`);
  await button.scrollIntoViewIfNeeded();
  await held.on(button);
  await settle(page);
  return held;
}
const shapeNow = async (page: Page) =>
  (await retouched(page)).find(({ kind }) => ['shape', 'path'].includes(kind));

/** On a phone the rest of its options is in a sheet. */
async function openOptions(
  page: Page,
  on: Awaited<ReturnType<typeof hand>>['on'],
  name: string,
) {
  if (!isPhone(page)) return;
  await on(page.getByRole('button', { name, exact: true }));
  await settle(page);
}

export function shapesByFinger() {
  test('a finger puts pins on a shape and pulls one', async ({ page }) => {
    const { tap, drag } = await openShape(page, 'pins');
    await tap([220, 200]);
    await tap([300, 200]);
    await tap([380, 200]);
    await expect(page.locator('[data-pin]')).toHaveCount(3);
    await expectFingerSized({ pins: page.locator('[data-pin]') });
    await drag([
      [380, 200],
      [380, 140],
    ]);
    await expect
      .poll(async () => (await shapeNow(page))?.values.warp)
      .toBe('puppet');
  });

  test('a finger brushes a shape', async ({ page }) => {
    await openShape(page, 'pins');
    await page.keyboard.press('Shift+ControlOrMeta+X');
    await settle(page);
    const { drag } = await hand(page);
    await drag([
      [390, 200],
      [440, 200],
    ]);
    await expect.poll(async () => (await shapeNow(page))?.kind).toBe('path');
  });

  test('a finger lays a shape on a wall', async ({ page }) => {
    const { drag } = await openShape(page, 'perspective-grid');
    await expect(page.locator('[data-walls]')).toBeVisible();
    await expectFingerSized({
      corners: page.locator('[data-wall-corner]'),
      planes: page.locator('[data-lay-on]:visible'),
    });
    await drag([
      [250, 210],
      [340, 230],
    ]);
    const { left, right } = await sidesOf(page);
    expect(left).toBeGreaterThan(right + 10);
  });

  test('in Korean every word of theirs stands in one line', async ({
    page,
  }) => {
    for (const tool of ['pins', 'perspective-grid']) {
      const { on } = await openShape(page, tool, '/ko');
      await openOptions(page, on, '옵션');
      await drawnNow(page);
      await expectNoHorizontalOverflow(page);
      await expectNoCutText(page, tool);
      expect(await wrappedLabels(page), tool).toEqual([]);
      if (tool !== 'pins') continue;
      if (isPhone(page)) await page.keyboard.press('Escape');
      await page.keyboard.press('Shift+ControlOrMeta+X');
      await settle(page);
      await openOptions(page, on, '옵션');
      await expectNoCutText(page, 'liquify');
      expect(await wrappedLabels(page), 'liquify').toEqual([]);
    }
  });
}
