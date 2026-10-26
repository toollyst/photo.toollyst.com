import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  test,
} from '../fixtures';
import { FIRST_SCREEN, HOME_FIRST, HOME_LATER, heightsOf } from './screens';

// A phone's sections are one column, taller than its window whatever its
// height: they take their content's height, the same at every height.

// Each test opens a page at many sizes.
test.describe.configure({ timeout: 90_000 });

test('a phone’s sections take their content’s height', async ({ page }) => {
  const width = page.viewportSize()?.width ?? 412;
  for (const path of ['/', '/samples', '/samples/product-ad']) {
    const seen: string[] = [];
    for (const height of [640, 760, 900]) {
      await page.setViewportSize({ width, height });
      await page.goto(path);
      seen.push(
        JSON.stringify(
          await heightsOf(
            page,
            path === '/' ? `${HOME_FIRST}, ${HOME_LATER}` : FIRST_SCREEN,
          ),
        ),
      );
      await expectNoHorizontalOverflow(page);
      await expectNoCutText(page, `${path} at ${height}`);
    }
    // The picture under a sample's title is the one bound by the window.
    if (path !== '/samples/product-ad') expect(new Set(seen).size).toBe(1);
  }
});
