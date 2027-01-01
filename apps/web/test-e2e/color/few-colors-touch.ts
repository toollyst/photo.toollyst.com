import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  openWithPicker,
  settle,
  test,
  ui,
  wrappedLabels,
} from '../fixtures';
import { expectFingerSized } from '../polish';
import { scene } from '../screens/add-sheet';
import { openValues } from '../screens/column';
import { hand } from '../selection/area-finger';
import { tableOf, valuesOf, withFewColors } from './few-colors';

/* The table of few colors by a finger (docs/build/items/N-25.md), for the phone's tests and the tablet's. */

export function fewColorsByFinger() {
  for (const [path, keep, remove] of [
    ['/', 'Hold this color', 'My colors'],
    ['/ko', '이 색 지키기', '내 색'],
  ] as const) {
    test(`a finger keeps a color and takes the table for its own: ${path}`, async ({
      page,
    }) => {
      await page.goto(path);
      await openWithPicker(page, [scene()]);
      const id = await withFewColors(page, { count: 64 });
      const { column } = ui(page);
      const { on } = await hand(page);
      if (!(await column.isVisible())) await openValues(page);
      const { part, colors, picked, all } = tableOf(page);
      await expect.poll(() => colors.count()).toBeGreaterThan(20);
      const before = await all();
      await on(colors.nth(9));
      await on(picked.getByRole('button', { name: keep }));
      await expect
        .poll(async () => (await valuesOf(page, id)).table)
        .toEqual([{ color: before[9] }]);
      for (const colorScheme of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme });
        await settle(page);
        await expectFingerSized({
          table: part.locator('button:not([data-of])'),
        });
        for (const color of (await colors.all()).slice(0, 8)) {
          const box = await color.boundingBox();
          expect(box?.width ?? 0).toBeGreaterThanOrEqual(36);
        }
        await expectNoCutText(page, `${path} few colors, ${colorScheme}`);
        await expectNoHorizontalOverflow(page);
        expect(await wrappedLabels(page)).toEqual([]);
      }
      await on(part.getByRole('button', { name: remove }));
      await expect
        .poll(async () => (await valuesOf(page, id)).from)
        .toBe('own');
      expect(await all()).toEqual(before);
    });
  }
}
