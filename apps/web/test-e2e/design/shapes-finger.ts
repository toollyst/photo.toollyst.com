import { start } from '../engine/agent';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  settle,
  test,
  ui,
  wrappedLabels,
} from '../fixtures';
import { rested } from '../masks/mask';
import { expectFingerSized } from '../polish';
import { retouched } from '../retouch/retouch';
import { blank } from '../selection/area-draw';
import { hand } from '../selection/area-finger';
import { own, SIZE } from './pen-finger';

/* Shapes drawn with a finger, for the tablet's and the phone's tests (docs/build/items/N-15.md). */

export function shapesByFinger() {
  for (const [path, theme, brush, shapes, star] of [
    ['/', 'light', 'Brush', 'Shapes', 'Star'],
    ['/ko', 'dark', '브러시', '도형', '별'],
  ] as const) {
    test(`a finger picks a star and draws it, ${path} ${theme}`, async ({
      page,
    }, info) => {
      await page.emulateMedia({ colorScheme: theme });
      await start(page, path);
      await blank(page, ...SIZE, '#101010');
      await expect(ui(page).stage).toBeVisible();
      await expect(page.locator('[data-slot="toast"]')).toHaveCount(0, {
        timeout: 15_000,
      });
      const finger = await hand(page);
      const { drag, on } = finger;
      const { editor } = ui(page);
      await on(
        editor.getByRole('button', { name: brush, exact: true }).first(),
      );
      if ((page.viewportSize()?.width ?? 0) < 640) {
        await on(editor.getByRole('button', { name: /^(Tool|도구): / }));
        await on(page.getByRole('menuitem', { name: shapes, exact: true }));
      } else {
        await on(own(page).getByRole('button', { name: shapes, exact: true }));
      }
      await settle(page);
      await on(editor.locator('[data-shape="star"]'));
      await expect(editor.getByRole('button', { name: star })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      await drag([
        [200, 120],
        [400, 300],
      ]);
      await rested(page);
      const [{ kind, values }] = await retouched(page);
      expect([kind, values.shape]).toEqual(['shape', 'star']);
      await expectNoCutText(page);
      await expectNoHorizontalOverflow(page);
      expect(await wrappedLabels(page)).toEqual([]);
      await expectFingerSized({ kinds: editor.locator('[data-shape]') });
      await page.screenshot({
        path: `test-results/shapes-${info.project.name}-${theme}.png`,
      });
    });
  }
}
