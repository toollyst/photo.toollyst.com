import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  test,
} from '../fixtures';
import {
  expectHomeScreens,
  FIRST_SCREEN,
  HOME_FIRST,
  HOME_LATER,
  heightsOf,
  screenOf,
} from './screens';

// On a tablet held up a section is a window too; a window too short for the
// words beside the cover lets the section grow, never cut.

// Each test opens a page at many sizes.
test.describe.configure({ timeout: 90_000 });

test('a tablet’s sections are a window each when held up', async ({ page }) => {
  for (const height of [900, 1180]) {
    await page.setViewportSize({ width: 820, height });
    await page.goto('/');
    await expectHomeScreens(page, `/ at ${height}`);
    for (const path of ['/samples', '/samples/product-ad']) {
      await page.goto(path);
      const first = await screenOf(page, '--pop-first-screen');
      for (const section of await heightsOf(page, FIRST_SCREEN))
        expect(section.height, `${path} at ${height}`).toBe(Math.round(first));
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
      // Never shorter than its screen.
      const first = Math.round(await screenOf(page, '--pop-first-screen'));
      const screen = Math.round(await screenOf(page));
      for (const section of await heightsOf(
        page,
        path === '/' ? HOME_FIRST : FIRST_SCREEN,
      ))
        expect(section.height).toBeGreaterThanOrEqual(first);
      if (path === '/')
        for (const section of await heightsOf(page, HOME_LATER))
          expect(section.height).toBeGreaterThanOrEqual(screen);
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
