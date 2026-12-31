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
import { boxesOn, openSign } from '../photo/photo-lines';
import { expectFingerSized } from '../polish';
import { closeValues } from '../screens/column';
import { photoBox } from '../selection/area-draw';
import { hand } from '../selection/area-finger';

/*
 * The text in the photo under a finger, for the tablet's and the phone's
 * tests (docs/build/items/A-12.md): the lines have their boxes, all of
 * them made texts at once, one by one from the list; every control in
 * reach in both languages.
 */

const NAMES = {
  '/': { add: 'Add', text: 'Text' },
  '/ko': { add: '추가', text: '텍스트' },
} as const;

/** Everything shown fits, is one line, and is sized for a finger, light and dark. */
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

export function photoTextByFinger(widths: readonly number[]) {
  for (const path of ['/', '/ko'] as const) {
    for (const width of widths) {
      test(`the photo's text by a finger: ${path}, ${width} px wide`, async ({
        page,
      }) => {
        test.setTimeout(90_000);
        const height = page.viewportSize()?.height ?? 800;
        await page.setViewportSize({ width, height });
        const phone = width < 640;
        await openSign(page, { path });
        const { editor, column, dock } = ui(page);
        const { on } = await hand(page);
        const place = await photoBox(page);
        await on(
          dock.getByRole('button', { name: NAMES[path].add, exact: true }),
        );
        await on(page.getByRole('tab', { name: NAMES[path].text }));
        await on(page.locator('[data-photo-text-way]'));
        await expect(boxesOn(page)).toHaveCount(3);
        await settle(page);
        if (phone) {
          await fits(page, {
            row: editor
              .locator('[data-phone-floor] [data-bar]')
              .getByRole('button'),
          });
          await on(
            editor.getByRole('button', { name: /^(Options|옵션)$/ }).last(),
          );
          await expect(column).toBeVisible();
        }
        await fits(page, {
          options: column.locator(
            '[data-bar] button:not([disabled], [class*="after:-inset-3"])',
          ),
        });
        if (phone) await closeValues(page);
        await expect.poll(() => photoBox(page)).toEqual(place);

        // All of them, from the row or the options; then one again by its box.
        await on(editor.locator('[data-lines-all]').first());
        await expect(boxesOn(page)).toHaveCount(0, { timeout: 30_000 });
        await page.keyboard.press('ControlOrMeta+z');
        await expect(boxesOn(page)).toHaveCount(3);
        await on(boxesOn(page).nth(1));
        await expect(page.locator('[data-typing-field]').first()).toBeAttached({
          timeout: 20_000,
        });
      });
    }
  }
}
