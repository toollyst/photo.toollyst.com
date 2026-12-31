import type { Page } from '@playwright/test';

import { type FindTool, openThings, readThere, takeFinder } from './find';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  settle,
  test,
  ui,
  wrappedLabels,
} from './fixtures';

/*
 * The options of the tools that find (docs/build/items/S-21.md) fit where
 * they are: in the narrowest column of a 1280 × 800 window the first value
 * of each shows without a scroll, and there and on a phone no label wraps
 * or is cut, in English and in Korean.
 */

const TOOLS: FindTool[] = [
  'select-people',
  'select-object',
  'select-color',
  'depth-range',
];

/** The first value of each tool's own. */
const firstOf = (page: Page, tool: FindTool, korean: boolean) => {
  const { column } = ui(page);
  switch (tool) {
    case 'select-people':
      return column.locator('[data-person="1"]');
    case 'select-object':
      return column.getByRole('button', {
        name: korean ? '부분' : 'Part',
        exact: true,
      });
    case 'select-color':
      return column.getByRole('spinbutton', {
        name: korean ? '허용 범위' : 'Tolerance',
        exact: true,
      });
    case 'depth-range':
      return column.getByRole('slider').first();
  }
};

for (const korean of [false, true]) {
  test(`the tools that find fit the narrowest column and a phone: ${korean ? 'Korean' : 'English'}`, async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 1280, height: 800 });
    await openThings(page, { path: korean ? '/ko' : '/' });
    const { column, editor } = ui(page);
    const edge = column.getByRole('separator').first();
    await edge.focus();
    for (let i = 0; i < 60; i++) await page.keyboard.press('ArrowRight');
    await expect
      .poll(async () => (await column.boundingBox())?.width)
      .toBeCloseTo(280, -1);

    for (const tool of TOOLS) {
      await takeFinder(page, tool);
      await readThere(page);
      await settle(page);
      const first = firstOf(page, tool, korean);
      // As the tool is taken: nothing was scrolled.
      await expect(first, tool).toBeInViewport({ ratio: 1 });
      await expectNoCutText(page, tool);
      await expectNoHorizontalOverflow(page);
      expect(await wrappedLabels(page), tool).toEqual([]);
    }

    await page.setViewportSize({ width: 390, height: 844 });
    await settle(page);
    for (const tool of TOOLS) {
      // From the row's list of the group's tools.
      await editor.locator('[data-bar] [aria-haspopup="menu"]').click();
      await page.locator(`[data-tool="${tool}"]`).click();
      await readThere(page);
      await settle(page);
      await expectNoCutText(page, `${tool} on a phone`);
      await expectNoHorizontalOverflow(page);
      expect(await wrappedLabels(page), `${tool} on a phone`).toEqual([]);
      await editor
        .getByRole('button', { name: korean ? '옵션' : 'Options', exact: true })
        .click();
      await expect(column).toBeVisible();
      await settle(page);
      await expectNoCutText(page, `${tool}, its options on a phone`);
      await expectNoHorizontalOverflow(page);
      expect(
        await wrappedLabels(page),
        `${tool}, its options on a phone`,
      ).toEqual([]);
      await page.keyboard.press('Escape');
      await expect(column).toBeHidden();
    }
  });
}
