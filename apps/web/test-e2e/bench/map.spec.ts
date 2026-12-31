import { expect, test } from '../fixtures';
import { type Place, withMap } from '../home/placed';

/*
 * How long a frame's work is as the map of 5,000 photos is pulled and gone
 * nearer (docs/build/items/N-10.md). Run by hand: `BENCH=1 … --project=bench`.
 */

test.use({ diskProfile: true });

test('5,000 photos on the map', async ({ page }) => {
  test.setTimeout(300_000);
  const places: Record<number, Place> = {};
  for (let i = 0; i < 5000; i++) {
    places[i] = {
      latitude: 35 + ((i * 37) % 1000) / 250,
      longitude: 126 + ((i * 91) % 1000) / 300,
    };
  }
  const { open, map } = await withMap(page, 5000, places);
  await open();
  await page.waitForTimeout(1500);
  const box = await map.boundingBox();
  if (!box) throw new Error('no map');
  for (const [name, zooms] of [
    ['the world', -40],
    ['the country', 0],
    ['a town', 6],
  ] as const) {
    await page.getByRole('button', { name: 'Show every photo' }).click();
    await page.mouse.move(box.x + 300, box.y + 300);
    for (let i = 0; i < Math.abs(zooms); i++) {
      await page.mouse.wheel(0, zooms < 0 ? 300 : -300);
    }
    await page.waitForTimeout(800);
    // The map's own drawing, a frame at a time.
    await page.evaluate(() => {
      const own = window.requestAnimationFrame.bind(window);
      const took: number[] = [];
      Object.assign(window, { took, own });
      window.requestAnimationFrame = (run) =>
        own((now) => {
          const from = performance.now();
          run(now);
          took.push(performance.now() - from);
        });
    });
    await page.mouse.down();
    for (let i = 0; i < 60; i++) {
      await page.mouse.move(box.x + 300 + i * 2, box.y + 300 + i);
      await page.waitForTimeout(16);
    }
    await page.mouse.up();
    const took = await page.evaluate(() => {
      const { took, own } = window as unknown as {
        took: number[];
        own: typeof requestAnimationFrame;
      };
      window.requestAnimationFrame = own;
      return took.sort((a, b) => a - b);
    });
    const at = (share: number) =>
      took[Math.floor((took.length - 1) * share)]?.toFixed(1);
    console.log(
      `${name}: ${took.length} frames, middle ${at(0.5)} ms, 95% ${at(0.95)} ms, longest ${at(1)} ms`,
    );
    expect(took.length).toBeGreaterThan(20);
  }
});
