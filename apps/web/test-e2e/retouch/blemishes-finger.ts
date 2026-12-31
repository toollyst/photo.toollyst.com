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
import { closeValues } from '../screens/column';
import { photoBox } from '../selection/area-draw';
import { hand } from '../selection/area-finger';
import { openFace } from './blemished';

/*
 * The blemish tool under a finger, for the tablet's and the phone's tests
 * (docs/build/items/A-08.md): healed as it is taken, a mole by its ring,
 * every control in reach in both languages.
 */

const NAMES = {
  '/': { group: 'Erase', tool: 'Blemishes' },
  '/ko': { group: '지우기', tool: '잡티' },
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

const rings = (page: Page, on: boolean) =>
  page.locator(`[data-blemish][aria-pressed="${on}"]`);

export function blemishesByFinger(widths: readonly number[]) {
  for (const path of ['/', '/ko'] as const) {
    for (const width of widths) {
      test(`blemishes by a finger: ${path}, ${width} px wide`, async ({
        page,
      }) => {
        test.setTimeout(90_000);
        const height = page.viewportSize()?.height ?? 800;
        await page.setViewportSize({ width, height });
        const phone = width < 640;
        await openFace(page, { path });
        await expect(page.locator('[data-slot="toast"]')).toHaveCount(0, {
          timeout: 15_000,
        });
        const { editor, column } = ui(page);
        const { on } = await hand(page);
        const place = await photoBox(page);
        const { group, tool } = NAMES[path];
        await on(
          editor
            .getByRole('toolbar', { name: /^(Photo tools|사진 도구)$/ })
            .getByRole('button', { name: group, exact: true }),
        );
        if (phone) {
          await on(editor.locator('[data-group-menu]'));
          await on(page.getByRole('menuitemradio', { name: tool }));
          await expect(page.getByRole('menu')).toHaveCount(0);
        } else await on(column.locator('[data-group-tool="blemishes"]'));
        await expect(rings(page, true)).toHaveCount(3);
        await settle(page);
        expect(await photoBox(page)).toEqual(place);
        await on(rings(page, false).first());
        await expect(rings(page, true)).toHaveCount(4);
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
        await on(column.locator('[data-blemishes-off]'));
        await expect(rings(page, true)).toHaveCount(0);
        if (phone) await closeValues(page);
        await expect.poll(() => photoBox(page)).toEqual(place);
      });
    }
  }
}
