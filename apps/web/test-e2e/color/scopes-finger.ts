import type { Locator, Page } from '@playwright/test';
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
import { closeValues, openValues } from '../screens/column';
import { onScreen } from '../selection/area-draw';
import { hand } from '../selection/area-finger';
import { boxOf, onBar, openBars, SIZE, takeSampler } from './scopes';

/*
 * The scopes and the color samples under a finger, for the tablet's and
 * the phone's tests (docs/build/items/N-03.md), in both languages and
 * themes.
 */

const TOOL = { '/': 'Color samples', '/ko': '색 표본' } as const;

async function fits(page: Page, controls: Record<string, Locator>) {
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    await settle(page);
    await expectFingerSized(controls);
    await expectNoCutText(page, colorScheme);
    await expectNoHorizontalOverflow(page);
    expect(await wrappedLabels(page)).toEqual([]);
  }
}

export function scopesByFinger(widths: readonly number[]) {
  for (const path of ['/', '/ko'] as const) {
    for (const width of widths) {
      test(`scopes and samples by a finger: ${path}, ${width} px wide`, async ({
        page,
      }) => {
        test.setTimeout(90_000);
        const height = page.viewportSize()?.height ?? 800;
        await page.setViewportSize({ width, height });
        const phone = width < 640;
        await openBars(page, path);
        const { on } = await hand(page);
        await openValues(page);
        for (const view of ['vectorscope', 'parade'] as const) {
          await on(boxOf(page).locator('[data-scope-menu]'));
          const items = page.getByRole('menu').getByRole('menuitemradio');
          await expect(items.first()).toBeVisible();
          await settle(page);
          await expectFingerSized({ items });
          await on(page.locator(`[data-scope-view="${view}"]`));
          await expect(boxOf(page)).toHaveAttribute('data-scope-shown', view);
          await fits(page, { menu: boxOf(page).locator('[data-scope-menu]') });
        }
        if (phone) await closeValues(page);

        await takeSampler(page, TOOL[path]);
        for (const bar of [1, 5]) {
          const [x, y] = await onScreen(page, SIZE, onBar(bar));
          await page.touchscreen.tap(x, y);
        }
        await expect(page.locator('[data-color-sample]')).toHaveCount(2);
        const { editor, column } = ui(page);
        const rows = editor.locator('[data-sample-row]');
        await expect(rows.first()).toContainText('191');
        if (phone) {
          await on(
            editor.getByRole('button', { name: /^(Options|옵션)$/ }).last(),
          );
          await expect(column).toBeVisible();
        }
        await fits(page, {
          options: column.locator('[data-bar] button:not([disabled])'),
        });
      });
    }
  }
}
