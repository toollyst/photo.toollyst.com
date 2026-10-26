import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  test,
} from '../fixtures';
import { linesOf } from './sample-page';
import { FIRST_SCREEN, HOME_SCREENS, heightsOf, screenOf } from './screens';

// A section is a screen (user 2026-10-26): the window under the bar, never
// under 42rem (a 760 px window) nor over 60rem; the pictures grow and shrink
// with it, the words keep their size.

const HEIGHTS = [640, 760, 900, 1200];

test('each of the home’s sections is a screen, whatever the window’s height', async ({
  page,
}) => {
  for (const width of [1024, 1280, 1920])
    for (const height of HEIGHTS) {
      await page.setViewportSize({ width, height });
      await page.goto('/');
      const screen = await screenOf(page);
      expect(screen).toBe(Math.min(960, Math.max(672, height - 88)));
      for (const section of await heightsOf(page, HOME_SCREENS))
        expect(section.height, `${section.name} at ${width}×${height}`).toBe(
          Math.round(screen),
        );
      await expectNoHorizontalOverflow(page);
      await expectNoCutText(page, `${width}×${height}`);
      for (const name of ['Coming soon for Mac and Windows', 'See the samples'])
        for (const label of await page.getByRole('button', { name }).all())
          expect(await linesOf(label), `${name} at ${width}×${height}`).toBe(1);
    }
});

test('the samples’ first screen is a screen too', async ({ page }) => {
  for (const [path, heights] of [
    ['/samples', HEIGHTS],
    ['/samples/product-ad', HEIGHTS],
    // A long title and a long request keep their size: a taller window fits them.
    ['/samples/noodle-pattern', [900, 1200]],
  ] as const)
    for (const height of heights) {
      await page.setViewportSize({ width: 1280, height });
      await page.goto(path);
      const screen = await screenOf(page);
      const [first] = await heightsOf(page, FIRST_SCREEN);
      expect(first?.height, `${path} at ${height}`).toBe(Math.round(screen));
      await expectNoHorizontalOverflow(page);
      await expectNoCutText(page, `${path} at ${height}`);
    }
});
