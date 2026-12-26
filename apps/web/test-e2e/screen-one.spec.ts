import { openGroup, openValues } from './column';
import { goTo100 } from './detail';
import { open, sliderOf } from './develop';
import { roughPhoto } from './engine/noise';
import { expect, test } from './fixtures';
import { engineDraws, expectZoom, idle } from './screen-pixels';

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
  // The middle and the corners of the stage, at each picture it draws.
  await page.evaluate(() => {
    const host = window as unknown as { __places: number[][] };
    host.__places = [];
    const own = CanvasRenderingContext2D.prototype.drawImage;
    let drawn = false;
    CanvasRenderingContext2D.prototype.drawImage = function (
      this: CanvasRenderingContext2D,
      ...args: unknown[]
    ) {
      if (this.canvas.closest?.('[data-stage-now] [data-image]')) drawn = true;
      return (own as (...all: unknown[]) => void).apply(this, args);
    } as typeof own;
    const look = () => {
      requestAnimationFrame(look);
      const canvas = [
        ...document.querySelectorAll<HTMLCanvasElement>(
          '[data-stage] canvas[role="img"]',
        ),
      ].at(-1);
      if (!drawn || !canvas) return;
      drawn = false;
      const { width, height } = canvas;
      const context = canvas.getContext('2d');
      const side = 60;
      const at = [
        [(width - side) / 2, (height - side) / 2],
        [0, 0],
        [width - side, 0],
        [0, height - side],
        [width - side, height - side],
      ];
      host.__places.push(
        at.map(([x, y]) => {
          const data = context?.getImageData(x, y, side, side).data ?? [];
          let sum = 0;
          for (let i = 0; i < data.length; i += 4) {
            sum = (sum * 31 + data[i]) % 1_000_000_007;
          }
          return sum;
        }),
      );
    };
    look();
  });
  const places = () =>
    page.evaluate(
      () => (window as unknown as { __places: number[][] }).__places,
    );
  const track = await slider.boundingBox();
  const thumb = await slider
    .locator('[data-slot="slider-thumb"]')
    .boundingBox();
  if (!track || !thumb) throw new Error('not laid out');
  const y = thumb.y + thumb.height / 2;
  await page.mouse.move(thumb.x + thumb.width / 2, y);
  await page.mouse.down();
  let count = (await places()).length;
  for (const to of [0.3, 0.45, 0.6, 0.75]) {
    await page.mouse.move(track.x + track.width * to, y);
    await expect
      .poll(async () => (await places()).length, { timeout: 20_000 })
      .toBeGreaterThan(count);
    const now = await places();
    // The first picture of the new value: everywhere another at once.
    const [last, next] = [now[count - 1], now[count]];
    if (last) {
      for (const [i, each] of next.entries()) {
        expect(each, `${to}, ${i}`).not.toBe(last[i]);
      }
    }
    count = now.length;
  }
  await page.mouse.up();
});
