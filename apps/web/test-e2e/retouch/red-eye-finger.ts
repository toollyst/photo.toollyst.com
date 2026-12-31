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
import { photoBox, type XY } from '../selection/area-draw';
import { hand } from '../selection/area-finger';
import { openEyes, SIZE } from './red-eyes';
import { retouched } from './retouch';

/*
 * The red eye tool under a finger, for the tablet's and the phone's tests
 * (docs/build/items/S-32.md): an eye pressed, those of the faces, one taken
 * off, every control in reach in both languages.
 */

const NAMES = {
  '/': { group: 'Erase', tool: 'Red eye' },
  '/ko': { group: '지우기', tool: '적목 현상' },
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

const EYES: XY[] = [
  [216, 204],
  [324, 204],
];

const marks = async (page: Page) =>
  (await retouched(page))
    .filter(({ kind }) => kind === 'red-eye')
    .map(({ values }) => (values.eyes as unknown[]).length);

export function eyesByFinger(widths: readonly number[]) {
  for (const path of ['/', '/ko'] as const) {
    for (const width of widths) {
      test(`red eyes by a finger: ${path}, ${width} px wide`, async ({
        page,
      }) => {
        test.setTimeout(90_000);
        const height = page.viewportSize()?.height ?? 800;
        await page.setViewportSize({ width, height });
        const phone = width < 640;
        await openEyes(page, EYES, { path });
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
        } else await on(column.locator('[data-group-tool="red-eye"]'));
        await settle(page);
        expect(await photoBox(page)).toEqual(place);

        // A finger lands beside so small a thing.
        const { touch } = await hand(page);
        const at = {
          x: place.left + ((EYES[0][0] + 9) * place.width) / SIZE[0],
          y: place.top + ((EYES[0][1] + 6) * place.height) / SIZE[1],
        };
        await touch('touchStart', [at]);
        await touch('touchEnd', []);
        await expect.poll(() => marks(page)).toEqual([1]);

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
        await on(column.locator('[data-eyes-found]'));
        await expect.poll(() => marks(page)).toEqual([2]);
        if (phone) await closeValues(page);
        await settle(page);
        await on(page.locator('[data-eye-mark="0"]'));
        await on(
          (phone ? editor : column)
            .locator('[data-eye-off]')
            .locator('visible=true')
            .first(),
        );
        await expect.poll(() => marks(page)).toEqual([1]);
        expect(await photoBox(page)).toEqual(place);
      });
    }
  }
}
