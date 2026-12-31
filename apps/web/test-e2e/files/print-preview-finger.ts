import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  test,
  wrappedLabels,
} from '../fixtures';
import { openPixels } from '../retouch/retouch';

/* The print preview under a finger (docs/build/items/S-83.md). */

export function printByFinger({ phone }: { phone: boolean }) {
  for (const [path, theme, words] of [
    [
      '/',
      'light',
      {
        shows: ['What changes', 'Inks', 'Ink total'],
        news: 'Newsprint',
        adjust: 'Adjust',
        more: 'More',
        done: 'Done',
      },
    ],
    [
      '/ko',
      'dark',
      {
        shows: ['달라지는 색', '잉크', '잉크 합'],
        news: '신문지',
        adjust: '보정',
        more: '더 보기',
        done: '완료',
      },
    ],
  ] as const) {
    for (const width of phone ? [360, 412] : [820]) {
      test(`the print, its inks and its paper by a finger: ${path}, ${width} px wide`, async ({
        page,
      }) => {
        await page.emulateMedia({ colorScheme: theme });
        const height = page.viewportSize()?.height ?? 800;
        await page.setViewportSize({ width, height });
        await openPixels(
          page,
          [600, 400],
          (x) => (x < 300 ? [220, 190, 150] : [0, 0, 255]),
          'press.png',
          path,
        );
        const bar = page.locator('[data-print-bar]');
        const check = async (what: string) => {
          await page.waitForTimeout(400);
          await expectNoCutText(page, what);
          await expectNoHorizontalOverflow(page);
          expect(await wrappedLabels(page), what).toEqual([]);
          const box = await bar.boundingBox();
          expect(box?.x).toBeGreaterThanOrEqual(0);
          expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(width);
        };
        if (phone) {
          await page.getByRole('button', { name: words.adjust }).tap();
          await page
            .getByRole('button', { name: words.more, exact: true })
            .first()
            .tap();
        }
        await page
          .getByRole('button', { name: /^(Print preview|인쇄 미리보기)$/ })
          .tap();
        if (phone) {
          await page
            .getByRole('button', { name: words.done, exact: true })
            .first()
            .tap();
        }
        await expect(bar).toBeVisible();
        await check('colors');
        // The ink where a finger is.
        const photo = await page.locator('[data-photo-shown]').boundingBox();
        if (!photo) throw new Error('no photo');
        await page.touchscreen.tap(
          photo.x + photo.width * 0.75,
          photo.y + photo.height / 2,
        );
        await expect(bar.locator('[data-ink-under]')).toContainText('M100');
        for (const name of words.shows) {
          if (phone) {
            await bar
              .getByRole('button', { name: /^(What is shown|보는 것): / })
              .tap();
            await page.getByRole('menuitemradio', { name, exact: true }).tap();
          } else {
            await bar.getByRole('button', { name, exact: true }).tap();
          }
          await check(name);
        }
        await bar
          .getByRole('button', { name: /^(Printed on|인쇄할 곳): / })
          .tap();
        await page.getByRole('radio', { name: words.news }).tap();
        await page
          .getByRole('button', { name: words.more, exact: true })
          .last()
          .tap();
        await check('settings');
        if (phone) {
          await page.getByRole('button', { name: words.done }).tap();
        } else await page.keyboard.press('Escape');
        await expect(bar.locator('[data-print-total]')).toContainText('240%');
        await bar.getByRole('button').last().tap();
        await expect(bar).toHaveCount(0);
      });
    }
  }
}
