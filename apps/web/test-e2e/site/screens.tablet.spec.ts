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

const PATHS = ['/', '/samples', '/samples/product-ad'];

for (const height of [900, 1180])
  for (const path of PATHS)
    test(`a tablet’s ${path} has a window per section when held up at ${height}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 820, height });
      await page.goto(path);
      if (path === '/') await expectHomeScreens(page, `/ at ${height}`);
      else {
        const first = await screenOf(page, '--pop-first-screen');
        for (const section of await heightsOf(page, FIRST_SCREEN))
          expect(section.height, `${path} at ${height}`).toBe(
            Math.round(first),
          );
      }
    });

for (const height of [640, 760, 900, 1180])
  for (const path of PATHS)
    test(`nothing on ${path} runs over or is cut at 820×${height}`, async ({
      page,
    }) => {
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
