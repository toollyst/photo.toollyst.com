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

/*
 * Slices and assets under a finger (docs/build/items/S-82.md), in English
 * and in Korean, by day and by night, with a name that is very long.
 */
export function slicesByFinger({ phone }: { phone: boolean }) {
  for (const [path, language, theme, words] of [
    [
      '/',
      'English',
      'light',
      { crop: 'Crop', slices: 'Slices', divide: 'Divide in columns and rows' },
    ],
    [
      '/ko',
      'Korean',
      'dark',
      { crop: '자르기', slices: '분할 영역', divide: '열과 행으로 나누기' },
    ],
  ] as const) {
    test(`the photo is divided and a layer made a file in ${language}, ${theme}`, async ({
      page,
    }) => {
      test.setTimeout(60_000);
      await page.emulateMedia({ colorScheme: theme });
      await openPixels(page, WALL, wallAt, 'wall.png', path);
      await call(page, 'add_layer', {
        photoId: null,
        toolId: 'layer:shape',
        layerId: null,
        values: {
          shape: 'star',
          fill: '#ffcc00',
          placement: { x: 0.1, y: 0.1, width: 0.2, height: 0.3, rotation: 0 },
        },
      });
      const { editor, column } = ui(page);
      const check = async (what: string) => {
        await page.waitForTimeout(500);
        await page.screenshot({
          path: `test-results/slices-${phone ? 'phone' : 'tablet'}-${language}-${what}.png`,
        });
        await expectNoCutText(page, `${what}, ${language}`);
        await expectNoHorizontalOverflow(page);
        expect(await wrappedLabels(page), what).toEqual([]);
      };
      await editor
        .getByRole('button', { name: words.crop, exact: true })
        .first()
        .tap();
      if (phone) {
        await editor.getByRole('button', { name: /^(Tool|도구): / }).tap();
        await page
          .getByRole('menuitem', { name: words.slices, exact: true })
          .tap();
        await page.getByRole('button', { name: /^(Options|옵션)$/ }).tap();
      } else {
        await editor
          .getByRole('button', { name: words.slices, exact: true })
          .first()
          .tap();
      }
      await check('none');
      await column.locator('[data-slice-asset]').tap();
      await page.getByRole('menuitem').first().tap();
      await expect(column.locator('[data-slice-row="1"] img')).toBeVisible();
      const { layout } = (await call(page, 'get_photo', {
        photoId: null,
        detail: 'layers',
      })) as { layout: { slices: { id: string }[] } };
      await call(page, 'slices', {
        photoId: null,
        action: 'change',
        id: layout.slices[0].id,
        name: `a-very-long-name-${'of-an-asset-'.repeat(6)}`,
        box: null,
        of: null,
        alone: null,
        ids: null,
        scales: null,
      });
      await check('asset');
      await column.getByRole('button', { name: words.divide }).tap();
      const columns = column.getByRole('textbox', { name: /^(Columns|열)$/ });
      await columns.fill('3');
      await columns.press('Enter');
      await expect(column.locator('[data-slice-row]')).toHaveCount(4);
      await check('divided');
      await column
        .getByRole('combobox', { name: /^(Sizes|배율)$/ })
        .scrollIntoViewIfNeeded();
      await column.getByRole('combobox', { name: /^(Sizes|배율)$/ }).tap();
      await page
        .getByRole('option', { name: /^(Own scales|직접 정한 배율)$/ })
        .tap();
      await check('sizes');
      await column
        .locator('[data-slices-export]')
        .getByRole('button')
        .last()
        .scrollIntoViewIfNeeded();
      await check('export');
    });
  }
}
