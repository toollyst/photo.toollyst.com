import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  layoutChanges,
  measureLayout,
  settle,
  test,
} from '../fixtures';
import { linesOf } from './sample-page';
import {
  expectHomeScreens,
  FIRST_SCREEN,
  HOME_FIRST,
  heightsOf,
  screenOf,
} from './screens';

// A section is a window (user 2026-10-26): the first one with the bar over
// it, every later one on its own; kept between a 760 px window and a 1048
// px one. The pictures grow and shrink with it, the words keep their size.

const HEIGHTS = [640, 760, 900, 1200];

// Each test opens a page at many sizes.
test.describe.configure({ timeout: 90_000 });

test('each of the home’s sections is a window, whatever the window’s height', async ({
  page,
}) => {
  for (const width of [1024, 1280, 1920])
    for (const height of HEIGHTS) {
      const where = `${width}×${height}`;
      await page.setViewportSize({ width, height });
      await page.goto('/');
      expect(await screenOf(page), where).toBe(
        Math.min(1048, Math.max(760, height)),
      );
      await expectHomeScreens(page, where);
      // Between its least and most, the bar and the first screen are the window.
      if (height >= 760 && height <= 1048) {
        const bar = await page.locator('header').boundingBox();
        const [first] = await heightsOf(page, HOME_FIRST);
        expect(
          Math.round((bar?.height ?? 0) + (first?.height ?? 0)),
          where,
        ).toBe(height);
      }
      await expectNoHorizontalOverflow(page);
      await expectNoCutText(page, where);
      for (const name of ['Coming soon for Mac and Windows', 'See the samples'])
        for (const label of await page.getByRole('button', { name }).all())
          expect(await linesOf(label), `${name} at ${where}`).toBe(1);
    }
});

test('the Korean home’s sections are windows too', async ({ page }) => {
  for (const height of [900, 1200]) {
    await page.setViewportSize({ width: 1280, height });
    await page.goto('/ko');
    await expectHomeScreens(page, `/ko at ${height}`);
    await expectNoCutText(page, `/ko at ${height}`);
  }
});

test('the samples’ first screen is one too', async ({ page }) => {
  for (const [path, heights] of [
    ['/samples', HEIGHTS],
    ['/samples/product-ad', HEIGHTS],
    // A long title and a long request keep their size: a taller window fits them.
    ['/samples/noodle-pattern', [900, 1200]],
  ] as const)
    for (const height of heights) {
      await page.setViewportSize({ width: 1280, height });
      await page.goto(path);
      const first = await screenOf(page, '--pop-first-screen');
      const [section] = await heightsOf(page, FIRST_SCREEN);
      expect(section?.height, `${path} at ${height}`).toBe(Math.round(first));
      await expectNoHorizontalOverflow(page);
      await expectNoCutText(page, `${path} at ${height}`);
    }
});

test('an answer opens under its question, and nothing over it moves', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/');
  const questions = page.locator('#questions summary');
  await questions.nth(2).scrollIntoViewIfNeeded();
  // The section's title, the questions over the one opened and its own.
  const OVER = '#questions h2, #questions details:nth-of-type(-n+3) > summary';
  const before = await measureLayout(page, OVER);
  await questions.nth(2).click();
  await settle(page);
  expect(layoutChanges(before, await measureLayout(page, OVER))).toEqual([]);
});

test('the wall covers its window, however tall', async ({ page }) => {
  for (const [width, height] of [
    [1920, 1200],
    [1280, 760],
    [820, 1180],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.goto('/');
    const wall = page.locator('[aria-labelledby="home-start"]');
    await wall.scrollIntoViewIfNeeded();
    // Each corner of the section, in the tilted rows' own frame, falls
    // between the first row's top and the last row's foot (the night between
    // the cards is the wall's; above or below the rows it would be bare).
    const bare = await wall.evaluate((section) => {
      const rows = [...section.querySelectorAll<HTMLElement>('.site-wall-row')];
      const tilted = rows[0]?.parentElement;
      const last = rows.at(-1);
      if (!tilted || !last) return ['no rows'];
      const turn = new DOMMatrix()
        .rotate(Number.parseFloat(getComputedStyle(tilted).rotate) || 0)
        .inverse();
      const at = tilted.getBoundingClientRect();
      const [middleX, middleY] = [
        at.left + at.width / 2,
        at.top + at.height / 2,
      ];
      const [top, foot] = [
        rows[0].offsetTop,
        last.offsetTop + last.offsetHeight,
      ];
      const box = section.getBoundingClientRect();
      const out: string[] = [];
      for (const [x, y] of [
        [box.left, box.top],
        [box.right, box.top],
        [box.left, box.bottom],
        [box.right, box.bottom],
      ] as const) {
        const local = turn.transformPoint({ x: x - middleX, y: y - middleY });
        const down = local.y + tilted.offsetHeight / 2;
        const along = local.x + tilted.offsetWidth / 2;
        if (down < top || down > foot || along < 0)
          out.push(`${Math.round(x)},${Math.round(y)}`);
      }
      return out;
    });
    expect(bare, `${width}×${height}`).toEqual([]);
  }
});

test('a big window’s pictures grow with it, the words keep their lines', async ({
  page,
}) => {
  const WORDS = ['#app h1', '#what h2', '#design h2', '#questions h2'];
  const look = async (width: number, height: number) => {
    await page.setViewportSize({ width, height });
    await page.goto('/');
    const widthOf = (selector: string) =>
      page
        .locator(selector)
        .first()
        .evaluate((node) => Math.round(node.getBoundingClientRect().width));
    return {
      frame: await widthOf('header'),
      words: await Promise.all(WORDS.map(widthOf)),
      // The questions' answers, beside their title.
      answers: await widthOf('#questions > :last-child'),
      pictures: await Promise.all(['#app figure', '#design img'].map(widthOf)),
    };
  };
  // A 1280 × 800 window and a wide but short one keep the 1240 frame.
  const usual = await look(1280, 800);
  expect(usual.frame).toBe(1240);
  expect((await look(1920, 760)).frame).toBe(1240);
  for (const [width, height] of [
    [1920, 1200],
    [2560, 1440],
  ] as const) {
    const where = `${width}×${height}`;
    const big = await look(width, height);
    expect(big.frame, where).toBe(1600);
    expect(big.words).toEqual(usual.words);
    expect(big.answers).toBe(usual.answers);
    for (const [at, picture] of big.pictures.entries())
      expect(picture, where).toBeGreaterThan((usual.pictures[at] ?? 0) + 100);
    await expectNoHorizontalOverflow(page);
    await expectHomeScreens(page, where);
  }
});
