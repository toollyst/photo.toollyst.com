import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  test,
} from '../fixtures';
import { FIRST_SCREEN, HOME_SCREENS, heightsOf, screenOf } from './screens';

// On a tablet held up a section is a screen too; a window too short for the
// words beside the cover lets the section grow, never cut.

test('a tablet’s sections are a screen each when held up', async ({ page }) => {
  for (const height of [900, 1180]) {
    await page.setViewportSize({ width: 820, height });
    for (const path of ['/', '/samples', '/samples/product-ad']) {
      await page.goto(path);
      const screen = await screenOf(page);
      const sections = await heightsOf(
        page,
        path === '/' ? HOME_SCREENS : FIRST_SCREEN,
      );
      for (const section of sections)
        expect(section.height, `${path} ${section.name} at ${height}`).toBe(
          Math.round(screen),
        );
    }
  }
});

test('nothing runs over or is cut at any height', async ({ page }) => {
  for (const height of [640, 760, 900, 1180])
    for (const path of ['/', '/samples', '/samples/product-ad']) {
      await page.setViewportSize({ width: 820, height });
      await page.goto(path);
      await expectNoHorizontalOverflow(page);
      await expectNoCutText(page, `${path} at ${height}`);
      // Never shorter than a screen.
      const screen = await screenOf(page);
      for (const section of await heightsOf(
        page,
        path === '/' ? HOME_SCREENS : FIRST_SCREEN,
      ))
        expect(section.height).toBeGreaterThanOrEqual(Math.round(screen));
    }
});

test('a section’s picture grows with the window and its words keep their size', async ({
  page,
}) => {
  // On a tablet held up the design's steps are bound by the height, not the width.
  const looks = [];
  for (const height of [900, 1180]) {
    await page.setViewportSize({ width: 820, height });
    await page.goto('/');
    const design = page.locator('#design');
    looks.push({
      picture: (await design.getByRole('img').first().boundingBox())?.width,
      title: await design
        .getByRole('heading')
        .evaluate((node) => getComputedStyle(node).fontSize),
    });
  }
  const [short, tall] = looks;
  expect(tall?.picture ?? 0).toBeGreaterThan((short?.picture ?? 0) + 100);
  expect(tall?.title).toBe(short?.title);
});
