import type { Page } from '@playwright/test';
import { fill } from '../color/develop';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  openWithPicker,
  photo,
  settle,
  test,
  ui,
  wrappedLabels,
} from '../fixtures';
import { historyOf, openHistory, said, tabOf } from '../layers/history';
import { expectFingerSized } from '../polish';
import { closeValues, onPhoto, openValues } from '../screens/column';
import {
  beforeOn,
  bytesOf,
  colorsIn,
  compareBar,
  compareButton,
  drawnNow,
  fields,
  lineOf,
  lookOn,
  nameIn,
  nowOn,
  saidOf,
  stageOf,
} from './compare';

/*
 * The comparing and the history brush under a finger (docs/build/items/
 * S-18.md, criterion 12): on a phone as narrow as they come and on an
 * upright tablet, in both languages, with two photos open.
 */

type Spot = { x: number; y: number };

const isPhone = (page: Page) => (page.viewportSize()?.width ?? 0) < 640;

async function fingerOn(page: Page) {
  const device = await page.context().newCDPSession(page);
  const touch = (type: string, touchPoints: Spot[]) =>
    device.send('Input.dispatchTouchEvent', {
      type: type as 'touchStart',
      touchPoints,
    });
  const middleOf = async (of: ReturnType<Page['locator']>): Promise<Spot> => {
    await of.scrollIntoViewIfNeeded();
    const box = await of.boundingBox();
    if (!box) throw new Error('nothing to press');
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };
  return {
    touch,
    middleOf,
    /** Held for as long as `during` takes. */
    async held(of: ReturnType<Page['locator']>, during: () => Promise<void>) {
      await touch('touchStart', [await middleOf(of)]);
      try {
        await during();
      } finally {
        await touch('touchEnd', []);
      }
    },
    async drag(from: Spot, to: Spot) {
      await touch('touchStart', [from]);
      for (const share of [0.1, 0.25, 0.5, 0.75, 1]) {
        await touch('touchMove', [
          {
            x: from.x + (to.x - from.x) * share,
            y: from.y + (to.y - from.y) * share,
          },
        ]);
      }
      // Rests, then up: from a finger flung away the browser takes the next tap as stopping it.
      await page.waitForTimeout(150);
      await touch('touchEnd', []);
    },
  };
}

/** How far a finger's press is a control's own, from its middle on: past what is drawn of it, too. */
const reachOf = (control: ReturnType<Page['locator']>) =>
  control.evaluate((el) => {
    const box = el.getBoundingClientRect();
    const [x, y] = [box.left + box.width / 2, box.top + box.height / 2];
    /** The pixels in a row, from the middle on both ways, that are its own. */
    const along = (across: number, down: number) => {
      const own = (n: number) =>
        el.contains(
          document.elementFromPoint(
            Math.floor(x) + across * n + 0.5,
            Math.floor(y) + down * n + 0.5,
          ),
        );
      let [from, to] = [0, 0];
      while (from > -60 && own(from - 1)) from -= 1;
      while (to < 60 && own(to + 1)) to += 1;
      return to - from + 1;
    };
    return { width: along(1, 0), height: along(0, 1) };
  });

/** Everything written is on its line, whole, and in the window. */
async function whole(page: Page) {
  await settle(page);
  expect(await wrappedLabels(page)).toEqual([]);
  await expectNoCutText(page);
  await expectNoHorizontalOverflow(page);
}

const noMenu = (page: Page) =>
  page.evaluate(() => {
    const asked = { menus: 0, selected: '' };
    Object.assign(window, { __asked: asked });
    window.addEventListener('contextmenu', (event) => {
      if (!event.defaultPrevented) asked.menus += 1;
    });
  });
const asked = (page: Page) =>
  page.evaluate(() => ({
    menus: (window as unknown as { __asked: { menus: number } }).__asked.menus,
    selected: String(getSelection()),
  }));

export function compareByFinger() {
  test.describe.configure({ timeout: 90_000 });

  for (const path of ['/', '/ko']) {
    const ko = path === '/ko';
    test(`what is held shows the photo as it was, and pressed the two are together (${path})`, async ({
      page,
    }) => {
      await page.goto(path);
      await openWithPicker(page, [
        await photo('other.jpg'),
        await fields(page, { width: 1500, height: 1000 }),
      ]);
      await settle(page);
      const strip = page.locator('[data-strip]');
      const button = compareButton(page);
      await whole(page);
      // The other photos folded away: their number is over the photo on a phone, the top bar the button's.
      if (await strip.isVisible()) {
        await strip
          .getByRole('button', {
            name: /^(Hide the open photos|열린 사진 숨기기)$/,
          })
          .tap();
        await expect(strip).toHaveCount(0);
      }
      await whole(page);
      await expectFingerSized({
        compare: button,
        photos: page.getByRole('button', {
          name: /^(Open photos|열린 사진), 2\/2$/,
        }),
      });
      await openValues(page);
      await fill(page, ko ? '노출' : 'Exposure', 50);
      await drawnNow(page);
      const finger = await fingerOn(page);
      await noMenu(page);
      const now = await bytesOf(nowOn(page));

      await finger.held(button, async () => {
        await expect(lookOn(page)).toHaveAttribute('data-look', 'before');
        await expect(saidOf(page)).toHaveText(
          ko ? '전: 연 때' : 'Before: As opened',
        );
        await page.waitForTimeout(700);
        await whole(page);
      });
      await expect(lookOn(page)).toHaveCount(0);
      await expect(button).toHaveAttribute('aria-pressed', 'false');
      await finger.held(
        await nameIn(page, ko ? '빛' : 'Light', ko ? '노출' : 'Exposure'),
        async () => {
          await expect(lookOn(page)).toHaveCount(1);
          await expect(saidOf(page)).toHaveText(
            ko ? '노출 뺀 그림' : 'Without Exposure',
          );
          await page.waitForTimeout(700);
        },
      );
      await expect(lookOn(page)).toHaveCount(0);
      expect(await asked(page)).toEqual({ menus: 0, selected: '' });
      expect(await bytesOf(nowOn(page))).toBe(now);

      await closeValues(page);
      await button.tap();
      await expect(beforeOn(page)).toBeVisible();
      const bar = compareBar(page);
      for (const each of await bar.getByRole('button').all()) {
        const { width, height } = await reachOf(each);
        // 44, between two pixels at the most.
        expect(Math.min(width, height)).toBeGreaterThanOrEqual(43);
      }
      await whole(page);
      // A long name is no wider than there is room for beside the photos' number.
      await bar
        .getByRole('button', { name: /^(Compared with|비교할 전)/ })
        .tap();
      await page
        .getByRole('menuitemradio', {
          name: ko ? '노출 0 → 50' : 'Exposure 0 → 50',
        })
        .tap();
      await expect(
        stageOf(page).locator('[data-compared="before"]'),
      ).toContainText('0 → 50');
      for (const each of await bar.getByRole('button').all()) {
        const { width, height } = await reachOf(each);
        expect(Math.min(width, height)).toBeGreaterThanOrEqual(43);
      }
      await whole(page);
      const line = lineOf(page);
      await expectFingerSized({ line });
      const from = await finger.middleOf(line);
      const { x } = await onPhoto(page, 0.75, 0.5);
      await finger.drag(from, { x, y: from.y + 6 });
      await expect(line).toHaveAttribute('aria-valuenow', '75');

      await bar
        .getByRole('button', { name: ko ? '좌우 나란히' : 'Side by side' })
        .tap();
      await expect(
        stageOf(page).locator('[data-compared="now"]'),
      ).toBeVisible();
      await whole(page);
      const boxes = async () => {
        const [before, now] = await Promise.all([
          stageOf(page).locator('[data-before]').boundingBox(),
          ui(page).stage.boundingBox(),
        ]);
        if (!before || !now) throw new Error('not two');
        return { before, now };
      };
      const two = await boxes();
      // One over the other: the larger way for a photo this wide in an upright window.
      expect(two.before.y + two.before.height).toBeLessThan(two.now.y);
      expect(two.before.width).toBeCloseTo(two.now.width, 0);
      // Two fingers on one, and both are where they were asked.
      const at = {
        x: two.before.x + two.before.width / 2,
        y: two.before.y + two.before.height / 2,
      };
      await finger.touch('touchStart', [
        { x: at.x - 20, y: at.y },
        { x: at.x + 20, y: at.y },
      ]);
      for (const apart of [30, 45, 60]) {
        await finger.touch('touchMove', [
          { x: at.x - apart, y: at.y },
          { x: at.x + apart, y: at.y },
        ]);
      }
      await finger.touch('touchEnd', []);
      await settle(page);
      const larger = await boxes();
      expect(larger.now.width).toBeGreaterThan(two.now.width * 1.5);
      expect(larger.before.width).toBeCloseTo(larger.now.width, 0);
      expect(larger.now.x - larger.before.x).toBeCloseTo(
        two.now.x - two.before.x,
        0,
      );
      expect(larger.now.y - larger.before.y).toBeCloseTo(
        two.now.y - two.before.y,
        0,
      );
      await bar
        .getByRole('button', { name: ko ? '비교 끝내기' : 'Stop comparing' })
        .tap();
      await expect(bar).toHaveCount(0);
    });

    test(`the history brush paints by a finger (${path})`, async ({ page }) => {
      await page.goto(path);
      await openWithPicker(page, [await fields(page)]);
      await settle(page);
      await openValues(page);
      await fill(page, ko ? '노출' : 'Exposure', 60);
      await drawnNow(page);
      await closeValues(page);
      const now = await colorsIn(nowOn(page), [
        [0.5, 0.3],
        [0.5, 0.8],
      ]);
      await openHistory(page);
      const opened = historyOf(page).line(ko ? '연 때' : 'As opened');
      const more = opened.getByRole('button', {
        name: ko ? /더보기|더 보기/ : /^More about/,
      });
      const finger = await fingerOn(page);
      if (await more.count()) await more.tap();
      else {
        // No room for its button in a list this narrow: held, the same menu.
        const line = opened.getByRole('button').first();
        await finger.held(line, async () => {
          await expect(page.getByRole('menu')).toBeVisible();
        });
      }
      await page
        .getByRole('menuitem', {
          name: ko ? '이때로 칠하기' : 'Paint this back',
        })
        .tap();
      const surface = stageOf(page).getByTestId('brush-handles');
      await expect(surface).toBeVisible();
      await whole(page);
      const a = await onPhoto(page, 0.2, 0.3);
      const b = await onPhoto(page, 0.8, 0.3);
      await finger.drag(a, b);
      await expect(
        stageOf(page).locator(
          'canvas[data-painted-back], canvas[data-strokes-over]',
        ),
      ).toHaveCount(0, { timeout: 20_000 });
      await drawnNow(page);
      const painted = await colorsIn(nowOn(page), [
        [0.5, 0.3],
        [0.5, 0.8],
      ]);
      expect(painted[0][1]).toBeLessThan(now[0][1] - 30);
      expect(painted[1]).toEqual(now[1]);
      if (isPhone(page)) {
        const bar = ui(page).editor.locator('[data-bar]');
        await expectFingerSized({ row: bar.getByRole('button') });
        await bar.getByRole('button', { name: /^(Options|옵션)$/ }).tap();
        await expect(ui(page).column).toBeVisible();
        await whole(page);
        await closeValues(page);
        await bar.getByRole('button', { name: /^(Done|완료)$/ }).tap();
        await expect(surface).toHaveCount(0);
      }
      await openHistory(page);
      expect((await said(page))[0]).toBe(ko ? '기록 브러시' : 'History brush');
      await tabOf(page, 'layers').tap();
    });
  }
}
