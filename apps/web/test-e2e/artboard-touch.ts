import { call } from './engine/agent';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  test,
  ui,
  wrappedLabels,
} from './fixtures';
import { openPixels, WALL, wallAt } from './retouch';

/* The artboards under a finger (docs/build/items/S-80.md). */

export function artboardsByFinger({ phone }: { phone: boolean }) {
  for (const [path, language, theme, words] of [
    [
      '/',
      'English',
      'light',
      { crop: 'Crop', artboard: 'Artboard', rows: 'Lay out in rows' },
    ],
    [
      '/ko',
      'Korean',
      'dark',
      { crop: '자르기', artboard: '아트보드', rows: '가지런히' },
    ],
  ] as const) {
    test(`pages are added, drawn and moved in ${language}, ${theme}`, async ({
      page,
    }) => {
      test.setTimeout(60_000);
      await page.emulateMedia({ colorScheme: theme });
      await openPixels(page, WALL, wallAt, 'wall.png', path);
      const check = async (what: string) => {
        await page.waitForTimeout(400);
        await page.screenshot({
          path: `test-results/artboards-${phone ? 'phone' : 'tablet'}-${language}-${what}.png`,
        });
        await expectNoCutText(page, `${what}, ${language}`);
        await expectNoHorizontalOverflow(page);
        expect(await wrappedLabels(page), what).toEqual([]);
      };
      const { editor } = ui(page);
      await editor
        .getByRole('button', { name: words.crop, exact: true })
        .first()
        .tap();
      if (phone) {
        // More of them than a phone's row holds: a list of them.
        await editor.getByRole('button', { name: /^(Tool|도구): / }).tap();
      }
      await (phone ? page : editor)
        .getByRole(phone ? 'menuitem' : 'button', {
          name: words.artboard,
          exact: true,
        })
        .tap();
      await check('none');
      await page.locator('[data-artboard-side="right"]').tap();
      await expect(page.locator('[data-artboard]')).toHaveCount(2);
      await check('two');
      if (phone) {
        await page.getByRole('button', { name: /^(Options|옵션)$/ }).tap();
      }
      await page.locator('[data-artboard-row="0"]').tap();
      await page.getByRole('button', { name: words.rows }).tap();
      await check('options');
      const { artboards } = (await call(page, 'artboards', {
        photoId: null,
        which: null,
        name: null,
        rect: null,
        gap: null,
        art: null,
        action: 'list',
      })) as { artboards: unknown[] };
      expect(artboards).toHaveLength(2);
    });
  }
}
