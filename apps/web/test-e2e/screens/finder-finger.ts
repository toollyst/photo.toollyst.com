import { newCanvas, start } from '../engine/agent';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  settle,
  test,
  ui,
  wrappedLabels,
} from '../fixtures';

/* Finding a command under a finger (docs/build/items/S-90.md). */

export function findByFinger({ widths }: { widths: number[] }) {
  for (const [path, theme, words] of [
    [
      '/',
      'light',
      { find: 'Find a command', typed: 'exposure', name: 'Exposure' },
    ],
    ['/ko', 'dark', { find: '기능 찾기', typed: 'ㄴㅊ', name: '노출' }],
  ] as const) {
    for (const width of widths) {
      test(`a command is found and done by a finger: ${path}, ${width} px wide`, async ({
        page,
      }) => {
        await page.emulateMedia({ colorScheme: theme });
        await page.setViewportSize({
          width,
          height: page.viewportSize()?.height ?? 800,
        });
        await start(page, path);
        await newCanvas(page, 600, 400, '#ffffff', 'Card');
        await settle(page);
        const { column, topBar } = ui(page);
        const button = topBar.getByRole('button', { name: words.find });
        const size = await button.boundingBox();
        expect(size?.height).toBeGreaterThanOrEqual(44);
        expect(size?.width).toBeGreaterThanOrEqual(44);
        await button.tap();
        const finder = page.getByRole('dialog', { name: words.find });
        const field = finder.getByRole('combobox');
        await expect(field).toBeVisible();
        await page.waitForTimeout(400);
        await expectNoCutText(page, 'the finder');
        await expectNoHorizontalOverflow(page);
        expect(await wrappedLabels(page)).toEqual([]);
        await field.fill(words.typed);
        const first = finder.getByRole('option').first();
        await expect(first).toContainText(words.name);
        const row = await first.boundingBox();
        expect(row?.height).toBeGreaterThanOrEqual(44);
        await first.tap();
        await expect(finder).toHaveCount(0);
        // Brought into view; the keyboard stays down.
        const value = column.getByRole('spinbutton', { name: words.name });
        await expect(value).toBeInViewport();
        await expect(value).not.toBeFocused();
        await expectNoHorizontalOverflow(page);
      });
    }
  }
}
