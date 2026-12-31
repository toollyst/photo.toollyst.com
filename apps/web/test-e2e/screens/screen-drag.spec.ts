import type { Page } from '@playwright/test';
import { dragSlider, fill, open, sliderOf, undoOnce } from '../color/develop';
import { placeOf } from '../engine/develop';
import { noisyPhoto, rgbPng, roughPhoto } from '../engine/models/noise';
import { expect, test, ui } from '../fixtures';
import {
  holdBefore,
  lookOn,
  nameIn,
  stageOf,
  whileHeld,
} from '../photo/compare';
import { goTo100, keepStage, offBy } from '../photo/detail';
import {
  engineDraws,
  expectZoom,
  idle,
  offPhoto,
  openCoded,
} from '../screen-pixels';
import { crossings, edgeThere, selectArea } from '../selection/selection';
import { toolIds } from './add-sheet';
import { openGroup, openValues } from './column';

/*
 * A value dragged at 100 % on a laptop's screen, two of its pixels to a CSS
 * px (docs/build/items/S-26.md): the photo's own pixels, the middle of what
 * is seen first, round it what showed there until its own come.
 */

test.use({
  viewport: { width: 1512, height: 982 },
  deviceScaleFactor: 2,
  launchOptions: { args: ['--force-device-scale-factor=2'] },
});

/** How far a part of the stage is from a picture of it kept before, the mean of 255, and how light it is. */
type Part = { finished: number; before: number; light: number };
type Seen = { middle: Part; round: Part; seams: Part };

/** Notes, for every picture the stage draws from now on, how far it is from two kept before (`keepStage`). */
const watch = (page: Page) =>
  page.evaluate(() => {
    type Kept = Record<string, ImageData>;
    const host = window as unknown as {
      __stage: Kept;
      __seen: Seen[];
      __stop: () => void;
    };
    host.__seen = [];
    const own = CanvasRenderingContext2D.prototype.drawImage;
    let drawn = false;
    CanvasRenderingContext2D.prototype.drawImage = function (
      this: CanvasRenderingContext2D,
      ...args: unknown[]
    ) {
      if (this.canvas.closest?.('[data-stage-now] [data-image]')) drawn = true;
      return (own as (...all: unknown[]) => void).apply(this, args);
    } as typeof own;
    let on = true;
    host.__stop = () => {
      on = false;
      CanvasRenderingContext2D.prototype.drawImage = own;
    };
    const look = () => {
      if (!on) return;
      requestAnimationFrame(look);
      const canvas = [
        ...document.querySelectorAll<HTMLCanvasElement>(
          '[data-stage] canvas[role="img"]',
        ),
      ].at(-1);
      if (!drawn || !canvas) return;
      drawn = false;
      const { width, height } = canvas;
      const now = canvas
        .getContext('2d')
        ?.getImageData(0, 0, width, height).data;
      const { before, finished } = host.__stage;
      if (!now || before.width !== width || finished.width !== width) return;
      const part = (rows: [number, number, number, number][], step: number) => {
        const sums = { finished: 0, before: 0, light: 0 };
        let count = 0;
        for (const [left, top, right, lower] of rows) {
          for (
            let y = Math.max(0, top);
            y < Math.min(height, lower);
            y += step
          ) {
            for (
              let x = Math.max(0, left);
              x < Math.min(width, right);
              x += step
            ) {
              const at = (y * width + x) * 4;
              for (const c of [0, 1, 2]) {
                sums.finished += Math.abs(now[at + c] - finished.data[at + c]);
                sums.before += Math.abs(now[at + c] - before.data[at + c]);
                sums.light += now[at + c];
              }
              count += 3;
            }
          }
        }
        return {
          finished: sums.finished / count,
          before: sums.before / count,
          light: sums.light / count,
        };
      };
      // The middle: as many of the photo's pixels as the view has CSS ones.
      const [left, top] = [width / 4, height / 4].map(Math.round);
      const [right, lower] = [width - left, height - top];
      host.__seen.push({
        middle: part([[left + 4, top + 4, right - 4, lower - 4]], 3),
        round: part(
          [
            [0, 0, width, top - 4],
            [0, lower + 4, width, height],
            [0, top + 4, left - 4, lower - 4],
            [right + 4, top + 4, width, lower - 4],
          ],
          3,
        ),
        seams: part(
          [
            [0, top - 3, width, top + 3],
            [0, lower - 3, width, lower + 3],
            [left - 3, top, left + 3, lower],
            [right - 3, top, right + 3, lower],
          ],
          1,
        ),
      });
    };
    look();
  });

const seen = (page: Page) =>
  page.evaluate(() => (window as unknown as { __seen: Seen[] }).__seen);

const stop = (page: Page) =>
  page.evaluate(() => (window as unknown as { __stop: () => void }).__stop());

/** Keeps what the stage shows once it no longer changes. */
async function keep(page: Page, name: string) {
  await expect
    .poll(
      async () => {
        await keepStage(page, `${name}?`);
        await page.waitForTimeout(150);
        await keepStage(page, name);
        return (await offBy(page, `${name}?`, name)).mean;
      },
      { timeout: 20_000 },
    )
    .toBe(0);
}

/** How soon isn't asked here: the full size, begun meanwhile, may keep the engine for seconds (grain's). */
const SLOW = { timeout: 20_000 };

test.describe('a value dragged at 100 % on 24 MP', () => {
  test.describe.configure({ timeout: 120_000 });

  for (const { name, group, photo, to } of [
    { name: 'Sharpening', group: 'Sharpness', photo: roughPhoto, to: 0.5 },
    { name: 'Luminance', group: 'Noise', photo: roughPhoto, to: 0.8 },
    // Every other pixel bluer: a color noise.
    { name: 'Color', group: 'Noise', photo: noisyPhoto, to: 0.5 },
    { name: 'Grain', group: 'Effects', photo: roughPhoto, to: 0.5 },
  ]) {
    test(`${name}: its own pixels in the middle, then round it, and nothing goes back`, async ({
      page,
    }) => {
      await page.goto('/');
      await open(page, photo());
      await engineDraws(page);
      await openValues(page);
      await goTo100(page, 'Sharpness');
      await expectZoom(page, '100%');
      await openGroup(page, group);
      await sliderOf(page, name).scrollIntoViewIfNeeded();
      await idle(page);
      await keep(page, 'before');
      await dragSlider(page, name, to);
      await idle(page);
      await keep(page, 'finished');
      const { mean } = await offBy(page, 'before', 'finished');
      expect(mean).toBeGreaterThan(1.2);
      await undoOnce(page);
      await idle(page);
      await keep(page, 'undone');
      expect((await offBy(page, 'before', 'undone')).mean).toBe(0);

      await watch(page);
      await dragSlider(page, name, to, { up: false });
      const isThere = (part: Part) => part.finished < 1;
      // The hand is held still: the middle, and all of it, are as they will be.
      await expect
        .poll(async () => {
          const last = (await seen(page)).at(-1);
          return !!last && [last.middle, last.round, last.seams].every(isThere);
        }, SLOW)
        .toBe(true);
      const drag = await seen(page);
      const middle = drag.findIndex((each) => isThere(each.middle));
      const all = drag.findIndex((each) => isThere(each.round));
      expect(middle).toBeLessThanOrEqual(all);
      // Until then what showed there, not a smaller copy of the new one.
      if (all > middle) {
        expect(drag[middle].round.before).toBeLessThan(mean);
      }

      // On to another value: round its middle the last one stays.
      const isOther = (each: Seen) => each.middle.finished > mean / 4;
      const track = await sliderOf(page, name).boundingBox();
      if (!track) throw new Error('no slider');
      await page.mouse.move(track.x + track.width * (to - 0.25), track.y + 8);
      await expect
        .poll(
          async () => (await seen(page)).slice(drag.length).some(isOther),
          SLOW,
        )
        .toBe(true);
      const changed = (await seen(page)).slice(drag.length).find(isOther);
      // Or, where that is quick, the new one: never what was before it all.
      expect(changed?.round.before).toBeGreaterThan(1);

      // And back, let go: from then on till it is done it is all there.
      await page.mouse.move(track.x + track.width * to, track.y + 8);
      await page.mouse.up();
      await expect
        .poll(async () => {
          const last = (await seen(page)).at(-1);
          return !!last && [last.middle, last.round].every(isThere);
        }, SLOW)
        .toBe(true);
      const from = (await seen(page)).length;
      await idle(page);
      await page.waitForTimeout(300);
      await stop(page);
      const after = (await seen(page)).slice(from - 1);
      for (const part of ['middle', 'round', 'seams'] as const) {
        expect(
          Math.max(...after.map((each) => each[part].finished)),
          part,
        ).toBeLessThan(1);
      }
    });
  }

  test('the middle is never lighter or darker than what is round it: sharpening after light, light after sharpening', async ({
    page,
  }) => {
    // As light all over, a fine texture on it to sharpen: so faint that its
    // light is that of the smaller copy it is gone from.
    const [width, height] = [6000, 4000];
    const stride = 1 + width * 3;
    const rows = Buffer.alloc(stride * height, 120);
    for (let y = 0; y < height; y++) {
      rows[y * stride] = 0;
      for (let x = 0; x < width; x++) {
        rows.fill(
          (x * 7 + y * 13) % 5 < 2 ? 123 : 118,
          y * stride + 1 + x * 3,
          y * stride + 4 + x * 3,
        );
      }
    }
    await page.goto('/');
    await open(page, rgbPng('even.png', width, height, rows));
    await engineDraws(page);
    await openValues(page);
    await goTo100(page, 'Sharpness');
    await openGroup(page, 'Light');
    await idle(page);
    await keep(page, 'before');
    await keep(page, 'finished');
    await watch(page);
    for (const [name, to] of [
      ['Sharpening', 0.4],
      ['Exposure', 0.62],
      ['Sharpening', 0.6],
      ['Exposure', 0.45],
      ['Sharpening', 0.3],
    ] as const) {
      await dragSlider(page, name, to, { steps: 5 });
      await page.waitForTimeout(120);
    }
    await idle(page);
    await stop(page);
    const pictures = await seen(page);
    expect(pictures.length).toBeGreaterThan(5);
    const lights = pictures.map(({ middle }) => middle.light);
    expect(Math.max(...lights) - Math.min(...lights)).toBeGreaterThan(10);
    const apart = pictures.map(({ middle, round }) =>
      Math.abs(middle.light - round.light),
    );
    expect(Math.max(...apart)).toBeLessThan(1);
  });

  test('smaller than 100 % it is the smaller copy, as ever', async ({
    page,
  }) => {
    await page.goto('/');
    await open(page, roughPhoto());
    await engineDraws(page);
    await openValues(page);
    await goTo100(page, 'Sharpness');
    await page.keyboard.press('ControlOrMeta+-');
    await expectZoom(page, '67%');
    await idle(page);
    // How large what the stage is drawn from is, in the drag.
    await page.evaluate(() => {
      const host = window as unknown as { __from: number[] };
      host.__from = [];
      const own = CanvasRenderingContext2D.prototype.drawImage;
      CanvasRenderingContext2D.prototype.drawImage = function (
        this: CanvasRenderingContext2D,
        ...args: unknown[]
      ) {
        if (this.canvas.closest?.('[data-stage-now] [data-image]')) {
          host.__from.push((args[0] as ImageBitmap).width);
        }
        return (own as (...all: unknown[]) => void).apply(this, args);
      } as typeof own;
    });
    await dragSlider(page, 'Sharpening', 0.5, { up: false });
    const from = () =>
      page.evaluate(() => (window as unknown as { __from: number[] }).__from);
    // The frame at the zoom gone to may come first.
    await expect.poll(from, { timeout: 20_000 }).toContain(2048);
    await page.mouse.up();
    await idle(page);
    for (const width of await from()) {
      expect([2048, 4096, 6000]).toContain(width);
    }
  });
});

test('the photo as it was, and without a value, are its own pixels at 100 % too', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await openCoded(page, 3000, 2000);
  await engineDraws(page);
  await goTo100(page, 'Sharpness');
  await openGroup(page, 'Light');
  await fill(page, 'Exposure', 30);
  await idle(page);
  const { stage } = ui(page);
  expect((await offPhoto(page, stage)).off).toBeGreaterThan(1000);
  await holdBefore(page);
  await expect(lookOn(page)).toHaveCount(1);
  expect((await offPhoto(page, lookOn(page))).off, 'as it was').toBe(0);
  await page.keyboard.up('Backslash');
  const off = await whileHeld(
    page,
    await nameIn(page, 'Light', 'Exposure'),
    async () => {
      await expect(lookOn(page)).toHaveCount(1, { timeout: 20_000 });
      return (await offPhoto(page, lookOn(page))).off;
    },
  );
  expect(off, 'without the value').toBe(0);
});

test('what is drawn over the photo is on its pixels: a selection’s line between two, a brush where it is pressed', async ({
  page,
}) => {
  test.setTimeout(60_000);
  const [W, H] = [3000, 2000];
  const rows = Buffer.alloc((1 + W * 3) * H, 200);
  for (let y = 0; y < H; y++) rows[y * (1 + W * 3)] = 0;
  await page.goto('/');
  await open(page, rgbPng('plain.png', W, H, rows));
  await engineDraws(page);
  await goTo100(page, 'Sharpness');
  // Pushed to between the pixels, as a trackpad does.
  await page.mouse.move(500, 400);
  await page.mouse.wheel(5.3, 3.6);
  await idle(page);
  const [x, y] = [1437, 961];
  await selectArea(page, { kind: 'rect', xy: [x / W, y / H, 81 / W, 63 / H] });
  await edgeThere(page);
  const [across, down] = await crossings(page, [
    [
      [(x - 20) / W, (y + 30.5) / H],
      [(x + 20) / W, (y + 30.5) / H],
    ],
    [
      [(x + 40.5) / W, (y - 20) / H],
      [(x + 40.5) / W, (y + 20) / H],
    ],
  ]);
  expect(across).toHaveLength(1);
  expect(down).toHaveLength(1);
  // Read by eighths of a CSS px: within half a pixel of the screen.
  expect(Math.abs(across[0].at * 2 - x)).toBeLessThanOrEqual(0.5);
  expect(Math.abs(down[0].at * 2 - y)).toBeLessThanOrEqual(0.5);
  await page.keyboard.press('ControlOrMeta+d');

  await page.keyboard.press('b');
  await ui(page).selectionBar.getByRole('button', { name: 'Black' }).click();
  const photo = await stageOf(page).locator('[data-stage-now]').boundingBox();
  if (!photo) throw new Error('no photo');
  const pressed = [1501, 1033];
  // The middle of that pixel on the screen.
  await page.mouse.click(
    photo.x + (pressed[0] + 0.5) / 2,
    photo.y + (pressed[1] + 0.5) / 2,
  );
  await expect.poll(() => toolIds(page)).toContain('layer:paint');
  await idle(page);
  // The dot's middle in the finished picture.
  const [px, py] = await placeOf(page, [0, 0, 0]);
  expect(Math.abs(px * W - pressed[0] - 0.5)).toBeLessThanOrEqual(0.5);
  expect(Math.abs(py * H - pressed[1] - 0.5)).toBeLessThanOrEqual(0.5);
});
