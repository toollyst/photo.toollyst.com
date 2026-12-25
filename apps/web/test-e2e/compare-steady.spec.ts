import type { Page } from '@playwright/test';

import { openGroup, put } from './column';
import {
  beforeOn,
  compareBar,
  compareButton,
  drawnNow,
  fields,
  framesSeen,
  lineOf,
  lookOn,
  nameIn,
  nowOn,
  saidOf,
  watchFrames,
  whileHeld,
} from './compare';
import { fill } from './develop';
import { call } from './engine/agent';
import { expect, openWithPicker, settle, test, ui } from './fixtures';
import { pictureFile } from './histogram';
import { historyOf, openHistory, tabOf } from './history';

/*
 * What a comparison does while its picture is on its way, where it lies, and
 * with no mouse (docs/build/items/S-18.md, criteria 1, 9 and 12).
 */

const open = async (page: Page, file?: Awaited<ReturnType<typeof fields>>) => {
  await page.goto('/');
  await openWithPicker(page, [file ?? (await fields(page))]);
  await settle(page);
};

const selectPhoto = (page: Page) =>
  call(page, 'select', { photoId: null, id: 'source', same: null });

/** What the render worker is asked to draw for a look reaches it this much later, and is counted. */
const slowLooks = (page: Page, ms: number) =>
  page.addInitScript((ms) => {
    const asked = { looks: 0 };
    Object.assign(window, { __asked: asked });
    const { postMessage } = Worker.prototype;
    Worker.prototype.postMessage = function (
      this: Worker,
      ...given: unknown[]
    ) {
      const [message] = given as [{ type?: string } | undefined];
      if (message?.type !== 'look') {
        Reflect.apply(postMessage, this, given);
        return;
      }
      asked.looks += 1;
      setTimeout(() => Reflect.apply(postMessage, this, given), ms);
    };
  }, ms);

const looks = (page: Page) =>
  page.evaluate(
    () => (window as unknown as { __asked: { looks: number } }).__asked.looks,
  );

test('let go before its picture came, nothing of the photo changes; what it waits for is said', async ({
  page,
}) => {
  await slowLooks(page, 1500);
  await open(page);
  await openGroup(page, 'Light');
  await fill(page, 'Exposure', 40);
  await drawnNow(page);
  const name = await nameIn(page, 'Light', 'Exposure');
  await watchFrames(page);
  await whileHeld(page, name, async () => {
    await expect(saidOf(page)).toHaveText('Without Exposure');
    await expect(saidOf(page).getByLabel('Working it out…')).toBeVisible();
  });
  // Its picture would have come by now.
  await page.waitForTimeout(1800);
  const { states, blank, boxes, columns } = await framesSeen(page);
  expect(states).toEqual(['photo']);
  expect(blank).toBe(0);
  expect([boxes.length, columns.length]).toEqual([1, 1]);
});

test('tapped, a snapshot is drawn once and is there from then on', async ({
  page,
}) => {
  await slowLooks(page, 900);
  await open(page);
  await openGroup(page, 'Light');
  await fill(page, 'Exposure', 40);
  await openHistory(page);
  const { take, chip } = historyOf(page);
  await take.click();
  await page.keyboard.type('Bright');
  await page.keyboard.press('Enter');
  await fill(page, 'Exposure', -40);
  await drawnNow(page);
  await chip('Bright').hover();
  await chip('Bright')
    .getByRole('button', { name: 'More about Bright' })
    .click();
  await page.getByRole('menuitem', { name: 'Compare with this' }).click();
  await expect(beforeOn(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(compareBar(page)).toHaveCount(0);
  // Cropped, it is another picture, and none has been drawn yet.
  await put(page, 'layer:crop', {
    area: { x: 0, y: 0, width: 0.8, height: 0.8 },
  });
  await selectPhoto(page);
  await drawnNow(page);
  const before = await looks(page);
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  await watchFrames(page);
  for (let i = 0; i < 12; i++) {
    await page.keyboard.down('Backslash');
    await page.waitForTimeout(100);
    await page.keyboard.up('Backslash');
    await page.waitForTimeout(100);
  }
  const { states, blank } = await framesSeen(page);
  expect((await looks(page)) - before).toBe(1);
  expect(blank).toBe(0);
  expect(states.filter((state) => state === 'look').length).toBeGreaterThan(2);
  await expect(compareButton(page)).toHaveAttribute('aria-pressed', 'false');
});

test('marks on the photo are where they are now: cropped, turned, straightened and made larger', async ({
  page,
}) => {
  await page.goto('/');
  const file = await pictureFile(
    page,
    'marks.png',
    'image/png',
    { width: 900, height: 600 },
    // Four red marks on gray, near its corners.
    (x, y) =>
      [250, 650].some((left) =>
        [170, 430].some((top) => Math.hypot(x - left, y - top) < 12),
      )
        ? [230, 30, 30, 255]
        : [110, 110, 110, 255],
  );
  await openWithPicker(page, [file]);
  await settle(page);
  await put(page, 'layer:perspective-crop', {
    top: { x1: 0.04, y1: 0.02, x2: 0.97, y2: 0.06 },
    bottom: { x1: 0.02, y1: 0.94, x2: 0.95, y2: 0.98 },
  });
  await put(page, 'layer:transform', { angle: 7 });
  await put(page, 'layer:crop', {
    area: { x: 0.08, y: 0.08, width: 0.84, height: 0.84 },
  });
  await put(page, 'layer:resize', { mode: 'scale', scale: 160 });
  await selectPhoto(page);
  await openGroup(page, 'Light');
  await fill(page, 'Exposure', 25);
  await put(page, 'layer:shape', {
    fill: '#0000ff',
    placement: { x: 0.45, y: 0.45, width: 0.1, height: 0.1, rotation: 0 },
  });
  await selectPhoto(page);
  await drawnNow(page);
  /** The middles of the red marks on a canvas, in its pixels, by its quarters. */
  const middles = (canvas: ReturnType<typeof nowOn>) =>
    canvas.evaluate((from: HTMLCanvasElement) => {
      const { width, height } = from;
      const copy = new OffscreenCanvas(width, height);
      const context = copy.getContext('2d');
      if (!context) throw new Error('no canvas');
      context.drawImage(from, 0, 0);
      const { data } = context.getImageData(0, 0, width, height);
      const sums = [0, 1, 2, 3].map(() => ({ x: 0, y: 0, all: 0 }));
      let blue = 0;
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const i = (y * width + x) * 4;
          if (data[i + 2] > data[i] + 60) blue += 1;
          const red = data[i] - data[i + 1] > 60 ? 1 : 0;
          if (!red) continue;
          const sum = sums[(x > width / 2 ? 1 : 0) + (y > height / 2 ? 2 : 0)];
          sum.x += x;
          sum.y += y;
          sum.all += 1;
        }
      }
      return {
        size: [width, height],
        blue,
        marks: sums.map(({ x, y, all }) => [x / all, y / all]),
      };
    });
  const now = await middles(nowOn(page));
  expect(now.blue).toBeGreaterThan(0);
  await compareButton(page).click();
  await expect(beforeOn(page)).toBeVisible();
  await settle(page);
  const was = await middles(beforeOn(page));
  expect(was.size).toEqual(now.size);
  expect(was.blue).toBe(0);
  for (const [i, [x, y]] of was.marks.entries()) {
    expect(Math.hypot(x - now.marks[i][0], y - now.marks[i][1])).toBeLessThan(
      1,
    );
  }
});

test('with the keys alone: on, the line, side by side and off, each said', async ({
  page,
}) => {
  await open(page);
  await openGroup(page, 'Light');
  await fill(page, 'Exposure', 40);
  await drawnNow(page);
  await compareButton(page).focus();
  await page.keyboard.press('Enter');
  const status = ui(page)
    .editor.getByRole('status')
    .filter({ hasText: 'Compared with how it was: As opened' });
  await expect(status).toHaveCount(1);
  const line = lineOf(page);
  await expect(line).toBeVisible();
  // On to the line, and it is moved by the arrows.
  for (let i = 0; i < 30; i++) {
    if (await line.evaluate((el) => el === document.activeElement)) break;
    await page.keyboard.press('Tab');
  }
  await expect(line).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(line).toHaveAttribute('aria-valuenow', '52');
  await page.keyboard.press('y');
  await expect(
    compareBar(page).getByRole('button', { name: 'Side by side' }),
  ).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await expect(compareBar(page)).toHaveCount(0);
  await expect(status).toHaveCount(0);

  // The value the focus is on, by its key.
  const number = ui(page).column.getByRole('spinbutton', { name: 'Exposure' });
  await number.focus();
  await page.keyboard.down('Alt');
  await page.keyboard.down('Backslash');
  await expect(lookOn(page)).toHaveCount(1);
  await expect(saidOf(page)).toHaveText('Without Exposure');
  await page.keyboard.up('Backslash');
  await page.keyboard.up('Alt');
  await expect(lookOn(page)).toHaveCount(0);
  await expect(number).toHaveValue('40');

  // The history: by the tab's arrows, its lines by Tab, and where it is.
  await tabOf(page, 'layers').focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  const { now, line: entry, history } = historyOf(page);
  await expect(history).toBeVisible();
  await expect(now).toHaveText('Exposure 0 → 40');
  const opened = entry('As opened').getByRole('button').first();
  for (let i = 0; i < 20; i++) {
    if (await opened.evaluate((el) => el === document.activeElement)) break;
    await page.keyboard.press('Tab');
  }
  await expect(opened).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(now).toHaveText('As opened');
  await expect(number).toHaveValue('0');
});
