import type { Page } from '@playwright/test';
import { test as base, expect, ui } from '../fixtures';
import { stageOf } from '../photo/compare';
import { photoBox } from '../photo/detail';
import {
  engineDraws,
  expectZoom,
  idle,
  offPhoto,
  openCoded,
} from '../screen-pixels';
import { edgeOf, edgeThere, selectArea } from '../selection/selection';

/*
 * The window taken from a screen of a pixel to a CSS px to one of two, and
 * back, the photo open (docs/build/items/S-26.md): two screens of the
 * browser's own, the window as large on both.
 */

const test = base.extend({
  // A window that is as large as it is, not a page made to look so: the
  // project's own size and pixels are for one that is.
  context: async ({ browser }, use) => {
    const context = await browser.newContext({
      viewport: null,
      deviceScaleFactor: undefined,
    });
    await use(context);
    await context.close();
  },
});

test.use({
  launchOptions: {
    args: [
      '--screen-info={1400x1000}{1400x1000 devicePixelRatio=2}',
      '--window-size=1200,900',
    ],
  },
});

/** Notes, frame by frame, what the photo's canvas holds: how many of its pixels, and whether any is bare. */
const watch = (page: Page) =>
  page.evaluate(() => {
    type Frame = { ratio: number; width: number; bare: boolean };
    const host = window as unknown as { __frames: Frame[]; __on: boolean };
    host.__frames = [];
    host.__on = true;
    const look = () => {
      if (!host.__on) return;
      requestAnimationFrame(look);
      const canvas = [
        ...document.querySelectorAll<HTMLCanvasElement>(
          '[data-stage] canvas[role="img"]',
        ),
      ].at(-1);
      const { width = 0, height = 0 } = canvas ?? {};
      const small = new OffscreenCanvas(40, 30).getContext('2d');
      if (canvas && width) small?.drawImage(canvas, 0, 0, 40, 30);
      const data = small?.getImageData(0, 0, 40, 30).data ?? [];
      let bare = !width || !height;
      for (let i = 3; i < data.length; i += 4) bare ||= data[i] < 255;
      host.__frames.push({ ratio: window.devicePixelRatio, width, bare });
    };
    look();
  });

const frames = (page: Page) =>
  page.evaluate(() => {
    const host = window as unknown as {
      __frames: { ratio: number; width: number; bare: boolean }[];
      __on: boolean;
    };
    host.__on = false;
    return host.__frames;
  });

/** How many pixels the selection's line is drawn on. */
const lineWidth = (page: Page) =>
  edgeOf(page).evaluate(
    (box) =>
      [...box.querySelectorAll('canvas')].find((c) => c.style.opacity === '1')
        ?.width ?? 0,
  );

test('the photo stays as large and where it was, the zoom is of the new screen, and it is drawn for its pixels', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await openCoded(page, 3000, 2000);
  await engineDraws(page);
  expect(await page.evaluate(() => window.devicePixelRatio)).toBe(1);
  for (let i = 0; i < 12; i++) {
    if ((await stageOf(page).getAttribute('data-zoom')) === '0.5') break;
    await page.keyboard.press('ControlOrMeta+=');
    await page.waitForTimeout(60);
  }
  await expectZoom(page, '50%');
  await page.mouse.move(400, 400);
  await page.mouse.wheel(31, 23);
  await selectArea(page, { kind: 'rect', xy: [0.45, 0.45, 0.1, 0.1] });
  await idle(page);
  await edgeThere(page);
  const line = await lineWidth(page);

  const session = await page.context().newCDPSession(page);
  const { windowId } = await session.send('Browser.getWindowForTarget');
  const bounds = await page.evaluate(() => [
    window.innerWidth,
    window.innerHeight,
  ]);
  /** To the other screen: where it stays as large in CSS px. */
  const moveTo = async (left: number, ratio: number) => {
    await session.send('Browser.setWindowBounds', {
      windowId,
      bounds: { left, top: 40 },
    });
    await expect
      .poll(() => page.evaluate(() => window.devicePixelRatio))
      .toBe(ratio);
    await idle(page);
    await edgeThere(page);
    expect(
      await page.evaluate(() => [window.innerWidth, window.innerHeight]),
    ).toEqual(bounds);
  };
  const expectSame = (
    now: Awaited<ReturnType<typeof photoBox>>,
    then: typeof now,
  ) => {
    for (const side of ['x', 'y', 'width', 'height'] as const) {
      expect(Math.abs(now[side] - then[side]), side).toBeLessThanOrEqual(1);
    }
  };

  const one = await photoBox(page);
  await watch(page);
  await moveTo(1450, 2);
  await expectZoom(page, '100%');
  const two = await photoBox(page);
  expectSame(two, one);
  await page.keyboard.press('ControlOrMeta+d');
  expect((await offPhoto(page, ui(page).stage)).off).toBe(0);
  await page.keyboard.press('ControlOrMeta+z');
  await edgeThere(page);
  expect(await lineWidth(page)).toBeGreaterThan(line * 1.8);

  await moveTo(40, 1);
  await expectZoom(page, '50%');
  expectSame(await photoBox(page), one);
  expect(await lineWidth(page)).toBe(line);

  const shown = await frames(page);
  expect(shown.filter(({ bare }) => bare)).toEqual([]);
  // Drawn for the screen it is on in the very frame it is there.
  const widths = new Map<number, number>();
  for (const { ratio, width } of shown) {
    if (!widths.has(ratio)) widths.set(ratio, width);
  }
  expect(widths.get(2)).toBeGreaterThan((widths.get(1) ?? 0) * 1.9);
  for (const { ratio, width } of shown) {
    expect(Math.abs(width - (widths.get(ratio) ?? 0))).toBeLessThanOrEqual(2);
  }
});
