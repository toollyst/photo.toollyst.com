import type { Page } from '@playwright/test';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  settle,
  test,
  ui,
  wrappedLabels,
} from '../fixtures';
import { expectFingerSized } from '../polish';
import { openPixels, type Rgb, retouched } from '../retouch/retouch';
import { openValues } from '../screens/column';
import { hand } from '../selection/area-finger';

/*
 * Image trace by a finger, for the tablet's and the phone's tests
 * (docs/build/items/S-57.md).
 */

const logoAt = (x: number, y: number): Rgb => {
  const disc = Math.min(1, Math.max(0, 100.5 - Math.hypot(x - 180, y - 200)));
  return [224, 32, 32].map((c) => Math.round(255 + (c - 255) * disc)) as Rgb;
};

async function openTrace(page: Page, path = '/') {
  await openPixels(page, [600, 400], logoAt, 'logo.png', path);
  const { on } = await hand(page);
  const { column } = ui(page);
  await openValues(page);
  const row = column.locator('[data-feature="trace"]');
  await row.scrollIntoViewIfNeeded();
  await on(row);
  await expect(column.locator('[data-trace-said]')).toContainText(/\d/);
  await settle(page);
  return { on, column };
}

export function traceByFinger() {
  test('a finger traces a picture, changes how and puts it on', async ({
    page,
  }) => {
    const { on, column } = await openTrace(page);
    await expectFingerSized({
      ways: column.locator('[data-way]:visible'),
      buttons: column.getByRole('button', { name: /^(Before|Apply|Back)$/ }),
    });
    await on(column.locator('[data-way="sketch"]'));
    await expect(column.locator('[data-way="sketch"]')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await on(column.locator('[data-way="logo"]'));
    await expect(column.locator('[data-trace-said]')).toContainText(
      '2 outlines, 8 points',
    );
    await on(column.getByRole('button', { name: 'Apply', exact: true }));
    await expect
      .poll(async () => (await retouched(page)).map(({ kind }) => kind))
      .toEqual(['path', 'path']);
  });

  test('in Korean every word of it stands in one line', async ({ page }) => {
    const { on, column } = await openTrace(page, '/ko');
    for (const way of ['logo', 'sketch', 'photo']) {
      await on(column.locator(`[data-way="${way}"]`));
      await settle(page);
      await expectNoHorizontalOverflow(page);
      await expectNoCutText(page, way);
      expect(await wrappedLabels(page), way).toEqual([]);
    }
    // A value changed has its way back beside it, in its own room.
    const colors = column.getByRole('spinbutton', { name: '색 수' }).first();
    await colors.fill('3');
    await colors.press('Enter');
    await settle(page);
    await expectNoHorizontalOverflow(page);
  });
}
