import { shapes } from '../canvas/line-up';
import { call, start } from '../engine/agent';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  settle,
  test,
  ui,
  wrappedLabels,
} from '../fixtures';
import { steps } from '../screens/add-sheet';
import { openValues } from '../screens/column';

/* Locking a part of a layer and the values of several by a finger (docs/build/items/S-94.md). */

export function locksByFinger({ widths }: { widths: number[] }) {
  for (const [path, theme, words] of [
    [
      '/',
      'light',
      {
        more: 'More',
        lock: 'Lock the place',
        locked: 'Locked: its place',
        fill: 'Mint',
      },
    ],
    [
      '/ko',
      'dark',
      {
        more: '더 보기',
        lock: '자리 잠그기',
        locked: '잠김: 자리',
        fill: '민트',
      },
    ],
  ] as const) {
    for (const width of widths) {
      test(`a part of a layer is locked, and several are filled at once: ${path}, ${width} px wide`, async ({
        page,
      }) => {
        await page.emulateMedia({ colorScheme: theme });
        await page.setViewportSize({
          width,
          height: page.viewportSize()?.height ?? 800,
        });
        await start(page, path);
        const [one] = await shapes(
          page,
          [
            { x: 0.1, y: 0.2, width: 0.2, height: 0.2 },
            { x: 0.5, y: 0.2, width: 0.2, height: 0.2, shape: 'star' },
          ],
          path,
        );
        const { editor, column } = ui(page);
        await call(page, 'select', { photoId: null, id: one, same: null });
        await settle(page);
        await openValues(page);
        await editor
          .getByRole('button', { name: words.more, exact: true })
          .first()
          .tap();
        // In a phone's sheet all of them are lines; elsewhere, behind one.
        const lock = page
          .getByRole('button', { name: words.lock, exact: true })
          .or(page.getByRole('menuitem', { name: words.lock, exact: true }));
        const behind = page.getByRole('menuitem', {
          name: /^(Lock a part|일부만 잠그기)$/,
        });
        await expect(lock.or(behind)).toBeVisible();
        await page.waitForTimeout(400);
        await expectNoCutText(page, 'the menu');
        await expectNoHorizontalOverflow(page);
        expect(await wrappedLabels(page)).toEqual([]);
        if (await behind.isVisible()) await behind.tap();
        await lock.tap();
        await settle(page);

        await call(page, 'select', { photoId: null, id: one, same: 'kind' });
        await settle(page);
        await openValues(page);
        await expect(column.locator('[data-many-values]')).toBeVisible();
        await expectNoCutText(page, 'the values of several');
        await expectNoHorizontalOverflow(page);
        expect(await wrappedLabels(page)).toEqual([]);
        await column
          .getByRole('button', { name: words.fill, exact: true })
          .first()
          .tap();
        await settle(page);
        const fills = (await steps(page))
          .filter(({ toolId }) => toolId === 'layer:shape')
          .map(({ values }) => values?.fill);
        expect(fills).toHaveLength(2);
        expect(fills[0]).toBe(fills[1]);
      });
    }
  }
}
