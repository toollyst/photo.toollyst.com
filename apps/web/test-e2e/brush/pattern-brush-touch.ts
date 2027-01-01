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
import { drawn, openPixels, retouched } from '../retouch/retouch';
import { closeValues } from '../screens/column';
import { photoBox, type XY } from '../selection/area-draw';
import { hand } from '../selection/area-finger';

/* A pattern painted by a finger (docs/build/items/N-24.md), for the phone's tests and the tablet's. */

const SIZE: XY = [600, 400];

export function patternByFinger() {
  for (const [path, name] of [
    ['/', 'Pattern brush'],
    ['/ko', '패턴 브러시'],
  ] as const) {
    test(`a finger paints a pattern and takes it back: ${path}`, async ({
      page,
    }) => {
      test.setTimeout(90_000);
      await openPixels(page, SIZE, () => [150, 150, 150], 'gray.png', path);
      await expect(page.locator('[data-slot="toast"]')).toHaveCount(0, {
        timeout: 15_000,
      });
      // The mouse that opened it would hold a tooltip open over the tools.
      await page.mouse.move(2, 2);
      const { editor, column } = ui(page);
      const { on, drag } = await hand(page);
      const phone = (page.viewportSize()?.width ?? 0) < 640;
      const place = await photoBox(page);
      await on(
        editor.getByRole('button', { name: /^(Brush|브러시)$/ }).first(),
      );
      await settle(page);
      if (phone) {
        await on(editor.getByRole('button', { name: /^(Tool|도구): / }));
        await on(page.getByRole('menuitem', { name, exact: true }));
      } else await on(column.locator('[data-group-tool="pattern-brush"]'));
      await settle(page);
      if (!phone) {
        await expect(
          column.locator('[data-group-tool="pattern-brush"]'),
        ).toHaveAttribute('aria-pressed', 'true');
      }
      const openOptions = async () => {
        if (!phone) return;
        await on(
          editor.getByRole('button', { name: /^(Options|옵션)$/ }).last(),
        );
        await expect(column).toBeVisible();
        await settle(page);
      };
      await openOptions();
      for (const colorScheme of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme });
        await settle(page);
        await expectFingerSized({
          options: column.locator(
            '[data-bar] button:not([disabled], [class*="after:-inset-3"])',
          ),
          patterns: column.locator('[data-pattern]'),
        });
        await expectNoCutText(page);
        await expectNoHorizontalOverflow(page);
        expect(await wrappedLabels(page)).toEqual([]);
      }
      await on(column.locator('[data-pattern="grid"]'));
      if (phone) await closeValues(page);
      await settle(page);
      expect(await photoBox(page)).toEqual(place);

      const way: XY[] = [
        [100, 150],
        [400, 160],
      ];
      await drag(way);
      const layers = async () =>
        (await retouched(page)).filter(({ kind }) => kind === 'shape');
      await expect
        .poll(async () => (await layers()).map((each) => each.values))
        .toMatchObject([{ fillPattern: 'grid', mask: 'brush' }]);
      await drawn(page);
      await on(
        (phone ? editor : column)
          .locator('[data-pattern-back], [data-pattern-way="back"]')
          .locator('visible=true')
          .first(),
      );
      await drag(way);
      await expect
        .poll(async () =>
          ((await layers())[0].values.maskStrokes as { erase: boolean }[]).map(
            ({ erase }) => erase,
          ),
        )
        .toEqual([false, true]);
      await drawn(page);
      expect(await photoBox(page)).toEqual(place);
    });
  }
}
