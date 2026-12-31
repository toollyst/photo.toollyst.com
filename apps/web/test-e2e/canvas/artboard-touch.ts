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

/* The artboards under a finger (docs/build/items/S-80.md). */

export function artboardsByFinger({ phone }: { phone: boolean }) {
  for (const [path, language, theme, words] of [
    [
      '/',
      'English',
      'light',
      {
        crop: 'Crop',
        artboard: 'Artboard',
        rows: 'Lay out in rows',
        scaled: 'And is scaled with it',
        width: 'Width',
      },
    ],
    [
      '/ko',
      'Korean',
      'dark',
      {
        crop: '자르기',
        artboard: '아트보드',
        rows: '가지런히',
        scaled: '크기도 함께',
        width: '너비',
      },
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
      const pages = async () => {
        const { artboards } = (await call(page, 'artboards', {
          photoId: null,
          which: null,
          name: null,
          rect: null,
          gap: null,
          art: null,
          action: 'list',
        })) as {
          artboards: {
            x: number;
            y: number;
            width: number;
            height: number;
          }[];
        };
        return artboards.map(({ x, y, width, height }) => [
          x,
          y,
          width,
          height,
        ]);
      };
      const [first, second] = await pages();
      expect(second).toBeDefined();
      // Made half as wide with what is on it, it is half as high too.
      await page.getByRole('switch', { name: words.scaled }).tap();
      const width = page.getByRole('textbox', { name: words.width }).first();
      await width.fill(String(first[2] / 2));
      await width.press('Enter');
      await expect
        .poll(pages)
        .toEqual([[first[0], first[1], first[2] / 2, first[3] / 2], second]);
      await check('scaled');
    });
  }
}
