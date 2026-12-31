import { open, sliderOf } from '../color/develop';
import { roughPhoto } from '../engine/models/noise';
import { expect, test } from '../fixtures';
import { goTo100 } from '../photo/detail';
import { engineDraws, expectZoom, idle } from '../screen-pixels';
import { openGroup, openValues } from './column';

/*
 * A large screen of a pixel to a CSS px (docs/build/items/S-26.md): what is
 * seen of a photo at 100 % is drawn all at once as a value is dragged,
 * however slow it is.
 */

test.use({
  viewport: { width: 1920, height: 1080 },
  deviceScaleFactor: 1,
  launchOptions: { args: ['--force-device-scale-factor=1'] },
});

/** Farther off than this, of 255, is another value's picture. */
const ANOTHER = 0.1;

test('each picture of a drag at 100 % is of all that is seen', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.goto('/');
  await open(page, roughPhoto());
  await engineDraws(page);
  await openValues(page);
  await goTo100(page, 'Sharpness');
  await expectZoom(page, '100%');
  await openGroup(page, 'Noise');
  const slider = sliderOf(page, 'Luminance');
  await slider.scrollIntoViewIfNeeded();
  await idle(page);
  // How far the middle and the corners of the stage are from what was there,
  // of 255, at each picture it draws.
  await page.evaluate(() => {
    const host = window as unknown as { __changes: number[][] };
    host.__changes = [];
    const own = CanvasRenderingContext2D.prototype.drawImage;
    let drawn = true;
    CanvasRenderingContext2D.prototype.drawImage = function (
      this: CanvasRenderingContext2D,
      ...args: unknown[]
    ) {
      if (this.canvas.closest?.('[data-stage-now] [data-image]')) drawn = true;
      return (own as (...all: unknown[]) => void).apply(this, args);
    } as typeof own;
    let last: Uint8ClampedArray[] | null = null;
    const look = () => {
      requestAnimationFrame(look);
      const canvas = [
        ...document.querySelectorAll<HTMLCanvasElement>(
          '[data-stage] canvas[role="img"]',
        ),
      ].at(-1);
      const context = canvas?.getContext('2d');
      if (!drawn || !canvas || !context) return;
      drawn = false;
      const { width, height } = canvas;
      const side = 60;
      const now = [
        [(width - side) / 2, (height - side) / 2],
        [0, 0],
        [width - side, 0],
        [0, height - side],
        [width - side, height - side],
      ].map(([x, y]) => context.getImageData(x, y, side, side).data);
      if (last) {
        host.__changes.push(
          now.map((data, at) => {
            const before = last?.[at] ?? data;
            const off = data.reduce(
              (sum, value, i) => sum + Math.abs(value - before[i]),
              0,
            );
            return off / (side * side * 3);
          }),
        );
      }
      last = now;
    };
    look();
  });
  /** The pictures of another value: all but what was there, drawn again. */
  const pictures = async () =>
    (
      await page.evaluate(
        () => (window as unknown as { __changes: number[][] }).__changes,
      )
    ).filter((places) => Math.max(...places) > ANOTHER);
  const track = await slider.boundingBox();
  const thumb = await slider
    .locator('[data-slot="slider-thumb"]')
    .boundingBox();
  if (!track || !thumb) throw new Error('not laid out');
  const y = thumb.y + thumb.height / 2;
  await page.mouse.move(thumb.x + thumb.width / 2, y);
  await page.mouse.down();
  for (const to of [0.3, 0.45, 0.6, 0.75]) {
    const count = (await pictures()).length;
    await page.mouse.move(track.x + track.width * to, y);
    await expect
      .poll(async () => (await pictures()).length, { timeout: 20_000 })
      .toBeGreaterThan(count);
  }
  await page.mouse.up();
  await idle(page);
  // Each of them is another everywhere at once.
  const all = await pictures();
  expect(all.map((places) => Math.min(...places) > ANOTHER)).toEqual(
    all.map(() => true),
  );
});
