import type { Page } from '@playwright/test';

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

for (const width of [1024, 1280, 1920])
  for (const height of HEIGHTS)
    test(`each of the home’s sections is a window at ${width}×${height}`, async ({
      page,
    }) => {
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
    });

for (const height of [900, 1200])
  test(`the Korean home’s sections are windows too at 1280×${height}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height });
    await page.goto('/ko');
    await expectHomeScreens(page, `/ko at ${height}`);
    await expectNoCutText(page, `/ko at ${height}`);
  });

for (const [path, heights] of [
  ['/samples', HEIGHTS],
  ['/samples/product-ad', HEIGHTS],
  // A long title and a long request keep their size: a taller window fits them.
  ['/samples/noodle-pattern', [900, 1200]],
] as const)
  for (const height of heights)
    test(`${path}’s first screen is one too at 1280×${height}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 1280, height });
      await page.goto(path);
      const first = await screenOf(page, '--pop-first-screen');
      const [section] = await heightsOf(page, FIRST_SCREEN);
      expect(section?.height, `${path} at ${height}`).toBe(Math.round(first));
      await expectNoHorizontalOverflow(page);
      await expectNoCutText(page, `${path} at ${height}`);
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

for (const [width, height] of [
  [1920, 1200],
  [1280, 760],
  [820, 1180],
  [3440, 1440],
  [5120, 1440],
] as const)
  test(`the wall covers its window at ${width}×${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/');
    const wall = page.locator('[aria-labelledby="home-start"]');
    await wall.scrollIntoViewIfNeeded();
    // Each corner of the section, in the tilted rows' own frame, falls
    // between the first row's top and the last row's foot (the night between
    // the cards is the wall's; above or below the rows it would be bare), and
    // inside every row however far it has drifted (a run of it, half the row).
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
      const end = Math.min(
        ...rows.map((row) => row.offsetLeft + row.offsetWidth / 2),
      );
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
        if (down < top || down > foot || along < 0 || along > end)
          out.push(`${Math.round(x)},${Math.round(y)}`);
      }
      return out;
    });
    expect(bare).toEqual([]);
  });

// A big window's frame widens: its pictures grow, the boxes of words keep
// the widths the 1240 frame gives them. Weighed against a window as wide
// but too short to widen the frame: a title's size follows the width
// (`--pop-type-giant` is 10vw up to 140 px), the frame doesn't change it.

const frameOf = (page: Page) =>
  page
    .locator('header')
    .evaluate((node) => Math.round(node.getBoundingClientRect().width));

for (const [width, height] of [
  [1280, 800],
  [1920, 760],
] as const)
  test(`a ${width}×${height} window keeps the 1240 frame`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/');
    expect(await frameOf(page)).toBe(1240);
  });

/** Each page's boxes of words, and the pictures that grow beside them. */
const BOXES = {
  '/': {
    words: [
      '#app h1',
      '#what h2',
      '#design h2',
      '#questions h2',
      // The questions' answers, beside their title.
      '#questions > :last-child',
    ],
    pictures: ['#app figure', '#design img'],
  },
  '/samples': { words: ['main h1'], pictures: [] },
  '/samples/product-ad': {
    words: ['#sample-title', '#steps ol'],
    pictures: [],
  },
} as const;

for (const [width, height] of [
  [1920, 1200],
  [2560, 1440],
] as const)
  for (const [path, boxes] of Object.entries(BOXES))
    test(`${path}’s box widths at ${width}×${height}: the frame widens, the words keep theirs`, async ({
      page,
    }) => {
      const look = async (width: number, height: number) => {
        await page.setViewportSize({ width, height });
        await page.goto(path);
        const widthOf = (selector: string) =>
          page
            .locator(selector)
            .first()
            .evaluate((node) => Math.round(node.getBoundingClientRect().width));
        return {
          frame: await frameOf(page),
          words: await Promise.all(boxes.words.map(widthOf)),
          pictures: await Promise.all(boxes.pictures.map(widthOf)),
        };
      };
      const usual = await look(width, 760);
      expect(usual.frame).toBe(1240);
      const big = await look(width, height);
      expect(big.frame).toBe(1600);
      expect(big.words).toEqual(usual.words);
      for (const [at, picture] of big.pictures.entries())
        expect(picture).toBeGreaterThan((usual.pictures[at] ?? 0) + 100);
      await expectNoHorizontalOverflow(page);
      if (path === '/') await expectHomeScreens(page, `${width}×${height}`);
    });
