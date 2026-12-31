import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  test,
  ui,
  wrappedLabels,
} from '../fixtures';
import { drawn, openPixels, retouched, WALL, wallAt } from '../retouch/retouch';

/* The Brush under a finger: every one of its screens fits, and it paints (docs/build/items/S-74.md). */

export function brushByFinger({ phone }: { phone: boolean }) {
  for (const [path, language, theme, words] of [
    [
      '/',
      'English',
      'light',
      {
        back: 'Back to the brush',
        change: 'Change this brush',
        symmetry: 'Symmetry',
        on: 'Mandala',
        like: 'Only like colors',
      },
    ],
    [
      '/ko',
      'Korean',
      'dark',
      {
        back: '브러시로 돌아가기',
        change: '브러시 고치기',
        symmetry: '대칭',
        on: '만다라',
        like: '비슷한 색만',
      },
    ],
  ] as const) {
    test(`its brushes, all of one and a symmetry fit and work, in ${language}, ${theme}`, async ({
      page,
    }) => {
      test.setTimeout(60_000);
      await page.emulateMedia({ colorScheme: theme });
      await openPixels(page, WALL, wallAt, 'wall.png', path);
      const check = async (what: string) => {
        await page.waitForTimeout(400);
        await expectNoCutText(page, `${what}, ${language}`);
        await expectNoHorizontalOverflow(page);
        expect(await wrappedLabels(page), what).toEqual([]);
        await page.screenshot({
          path: `test-results/brush-${phone ? 'phone' : 'tablet'}-${language}-${what}.png`,
        });
      };
      const { dock } = ui(page);
      await dock.getByRole('button', { name: /^(Brush|브러시)$/ }).tap();
      await check('row');
      if (phone) {
        await page.getByRole('button', { name: /^(Options|옵션)$/ }).tap();
      }
      const inHand = page.locator('[data-brush-in-hand]');
      await expect(inHand).toBeVisible();
      await check('options');
      await inHand.tap();
      const leaves = page.locator('[data-brush="ours:leaves"]');
      await leaves.scrollIntoViewIfNeeded();
      await expect(leaves.locator('canvas[data-drawn]')).toBeVisible();
      await leaves.tap();
      await expect(leaves).toHaveAttribute('aria-pressed', 'true');
      await check('list');
      await page.getByRole('button', { name: words.back }).tap();
      await page.getByRole('button', { name: words.change }).tap();
      for (const fold of await page.locator('[data-brush-fold]').all()) {
        const trigger = fold.getByRole('button').first();
        if ((await trigger.getAttribute('aria-expanded')) === 'false') {
          await trigger.tap();
        }
      }
      await check('editor');
      await page.getByRole('button', { name: words.back }).tap();
      await page.getByRole('switch', { name: words.like }).tap();
      await expect(page.locator('[data-like="on"]')).toBeVisible();
      await check('like');
      await page.getByRole('combobox', { name: words.symmetry }).tap();
      await page.getByRole('option', { name: words.on }).tap();
      await expect(page.locator('[data-symmetry="mandala"]')).toBeVisible();
      await check('symmetry');

      const stage = await page
        .locator('[data-photo-shown]')
        .first()
        .boundingBox();
      if (!stage) throw new Error('no photo');
      await page.touchscreen.tap(
        stage.x + stage.width * 0.3,
        stage.y + stage.height * 0.25,
      );
      await drawn(page);
      const [{ kind, strokes }] = await retouched(page);
      expect(kind).toBe('paint');
      expect(strokes[0]).toMatchObject({ symmetry: { kind: 'mandala' } });
      await check('painted');
    });
  }
}
