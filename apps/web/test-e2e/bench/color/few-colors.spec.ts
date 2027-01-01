import { withFewColors } from '../../color/few-colors';
import { setValues } from '../../engine/agent';
import { expect, openWithPicker, test, ui } from '../../fixtures';
import { largeScene } from '../../screens/add-sheet';
import { idle } from '../followed';
import { follows } from '../follows';

/*
 * 24 MP in few colors (docs/build/items/N-25.md): how long the photo at its
 * own size takes by each way of mixing, and how far behind the hand the
 * picture is while how many there are, and the grain, are dragged.
 *
 *   BENCH=1 bash scripts/e2e-web.sh bench/color --project=bench
 */

test('24 MP in few colors', async ({ page }) => {
  test.setTimeout(300_000);
  await page.goto('/');
  await openWithPicker(page, [await largeScene(page)]);
  await idle(page);
  const id = await withFewColors(page, { count: 64 });
  await idle(page, 60_000);
  for (const mixing of ['none', 'even', 'spread', 'woven']) {
    await setValues(page, id, { mixing: 'none', amount: 99 });
    await idle(page, 60_000);
    const start = Date.now();
    await setValues(page, id, { mixing, amount: 100 });
    await idle(page, 60_000);
    const time = Date.now() - start;
    console.log(`N-25 64 colors, ${mixing}, 24 MP: ${time} ms`);
    expect.soft(time, mixing).toBeLessThan(3000);
  }
  await setValues(page, id, { mixing: 'even', amount: 90 });
  await idle(page, 60_000);
  for (const name of ['How many colors', 'Grain']) {
    const slider = ui(page).column.getByRole('slider', { name });
    await slider.scrollIntoViewIfNeeded();
    const thumb = await slider.evaluate((input) => {
      const box = (
        input.closest('[data-slot="slider-thumb"]') ?? input
      ).getBoundingClientRect();
      return [box.x + box.width / 2, box.y + box.height / 2];
    });
    await page.mouse.move(thumb[0], thumb[1]);
    await page.mouse.down();
    const way = name === 'Grain' ? -1 : 1;
    const late = (
      await follows(
        page,
        Array.from({ length: 20 }, (_, i) => [
          thumb[0] + way * (i + 1) * 4,
          thumb[1],
        ]),
      )
    ).sort((a, b) => a - b);
    await page.mouse.up();
    await idle(page, 60_000);
    const middle = late[late.length >> 1];
    console.log(
      `N-25 ${name} dragged, 24 MP: median ${middle?.toFixed(0)}, most ${late.at(-1)?.toFixed(0)} ms, of ${late.length}`,
    );
    // One is worked out in 85 ms or so; the rest is the one before it and the
    // stage, drawn with no GPU here.
    expect.soft(middle, name).toBeLessThan(200);
  }
});
