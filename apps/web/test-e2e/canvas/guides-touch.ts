import { call } from '../engine/agent';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  test,
  ui,
  wrappedLabels,
} from '../fixtures';
import { openPixels, WALL, wallAt } from '../retouch/retouch';
import { openValues } from '../screens/column';

/*
 * Guides, the units, a line measured and things counted by a finger
 * (docs/build/items/S-81.md), in English and in Korean, by day and by night.
 */
export function guidesByFinger({ phone }: { phone: boolean }) {
  for (const [path, language, theme] of [
    ['/', 'English', 'light'],
    ['/ko', 'Korean', 'dark'],
  ] as const) {
    test(`guides are set and things counted in ${language}, ${theme}`, async ({
      page,
    }) => {
      test.setTimeout(60_000);
      await page.emulateMedia({ colorScheme: theme });
      await openPixels(page, WALL, wallAt, 'wall.png', path);
      const { column, editor } = ui(page);
      const check = async (what: string) => {
        await page.waitForTimeout(400);
        await page.screenshot({
          path: `test-results/guides-${phone ? 'phone' : 'tablet'}-${language}-${what}.png`,
        });
        await expectNoCutText(page, `${what}, ${language}`);
        await expectNoHorizontalOverflow(page);
        expect(await wrappedLabels(page), what).toEqual([]);
      };
      const screen = async (feature: string) => {
        await openValues(page);
        await column.locator(`[data-feature="${feature}"]`).tap();
      };
      await screen('guides');
      await column.getByRole('switch').first().tap();
      await column.locator('[data-guide-add="x"]').tap();
      await column.locator('[data-guide-add="y"]').tap();
      await expect(column.locator('[data-guide-list="2"]')).toBeVisible();
      await check('guides');
      await column.getByRole('button', { name: /^(Back|뒤로)$/ }).tap();
      await screen('document-settings');
      await column.getByRole('combobox').selectOption('mm');
      await check('units');
      await column.getByRole('button', { name: /^(Back|뒤로)$/ }).tap();
      await screen('grid');
      await column.getByRole('switch').first().tap();
      await check('grid');
      await column.getByRole('button', { name: /^(Back|뒤로)$/ }).tap();
      if (phone) await page.keyboard.press('Escape');

      // A guide by its mark, pressed: its number is there to be typed.
      await page.locator('[data-guide-mark]').first().tap();
      await expect(
        page.locator('[data-guide-number] input').first(),
      ).toBeVisible();
      await check('number');
      await page.keyboard.press('Escape');

      if (phone) {
        const photo = await page.locator('[data-photo-shown]').boundingBox();
        const ruler = await page.locator('[data-ruler="y"]').boundingBox();
        expect(photo?.x).toBeGreaterThan((ruler?.x ?? 0) + (ruler?.width ?? 0));
      }

      await editor
        .getByRole('button', { name: /^(Dimension|치수)$/ })
        .first()
        .tap();
      if (phone) {
        await editor.getByRole('button', { name: /^(Tool|도구): / }).tap();
        await page.getByRole('menuitem', { name: /^(Count|개수 세기)$/ }).tap();
      } else {
        await editor
          .getByRole('button', { name: /^(Count|개수 세기)$/ })
          .first()
          .tap();
      }
      const box = await page.locator('[data-photo-shown]').boundingBox();
      if (!box) throw new Error('no photo');
      for (const [x, y] of [
        [0.3, 0.3],
        [0.7, 0.4],
      ]) {
        await page.touchscreen.tap(
          box.x + box.width * x,
          box.y + box.height * y,
        );
      }
      await expect(page.locator('[data-count-mark]')).toHaveCount(2);
      if (phone) {
        await page.getByRole('button', { name: /^(Options|옵션)$/ }).tap();
      }
      await column.locator('[data-record="count"]').tap();
      await expect(column.locator('[data-records="1"]')).toBeVisible();
      await check('count');
      const { layout } = (await call(page, 'get_photo', {
        photoId: null,
        detail: null,
      })) as { layout?: { guides?: unknown[]; units?: string } };
      expect(layout?.guides).toHaveLength(2);
      expect(layout?.units).toBe('mm');
    });
  }
}
