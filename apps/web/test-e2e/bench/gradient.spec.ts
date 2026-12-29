import type { Page } from '@playwright/test';

import { largeScene } from '../add-sheet';
import { onScreen, type XY } from '../area-draw';
import { addLayer, call } from '../engine/agent';
import { expect, openWithPicker, settle, test, ui } from '../fixtures';
import { follows } from './follows';
import { tellMoves, traced } from './traced';

/*
 * A shape of eight fills and outlines on 24 MP (docs/build/items/S-54.md):
 * what a move costs the window while its gradient is dragged on the photo,
 * a color is dragged in the picker, and a row's width is pulled, and how
 * long until the picture has followed.
 *
 *   BENCH=1 bash scripts/e2e-web.sh bench/gradient --project=bench
 */

const SIZE: XY = [6000, 4000];

/** Lines round a star, each wider than the one over it, two of them graded. */
const LOOK = Array.from({ length: 8 }, (_, i) => ({
  type: i % 4 === 3 ? 'fill' : 'stroke',
  color: ['#cc3344', '#ffcc00', '#2244ff', '#ffffff'][i % 4],
  end: '#112233',
  paint: i % 4 === 2 ? 'linear' : 'color',
  width: 1 + i,
  opacity: 80,
  behind: i > 2,
}));

async function measure(
  page: Page,
  name: string,
  from: XY,
  way: (i: number) => XY,
) {
  const browser = page.context().browser();
  if (!browser) throw new Error('no browser');
  await page.mouse.move(...from);
  await page.mouse.down();
  tellMoves(
    `S-54 ${name}, 24 MP`,
    await traced(browser, page, async () => {
      for (let i = 0; i < 60; i++) {
        await page.mouse.move(...way(i));
        await page.waitForTimeout(16);
      }
    }),
    { budget: false },
  );
  await page.waitForTimeout(500);
  const late = (
    await follows(
      page,
      Array.from({ length: 15 }, (_, i) => way(60 + i)),
    )
  ).sort((a, b) => a - b);
  console.log(
    `S-54 ${name}, the picture after a move: median ${late[late.length >> 1]?.toFixed(0)}, most ${late.at(-1)?.toFixed(0)} ms, of ${late.length}`,
  );
  await page.mouse.up();
  await settle(page);
}

test('a shape of eight fills and outlines on 24 MP', async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto('/');
  await openWithPicker(page, [await largeScene(page)]);
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0, {
    timeout: 120_000,
  });
  await settle(page);
  const { stepId } = await addLayer(page, 'layer:shape', {
    shape: 'star',
    fill: '#ff8800',
    fillEnd: '#0033cc',
    fillStyle: 'gradient',
    stroke: '#cc3300',
    strokeWidth: 1,
    placement: { x: 0.2, y: 0.15, width: 0.6, height: 0.7, rotation: 0 },
    appearance: LOOK,
  });
  await call(page, 'select', { photoId: null, id: String(stepId), same: null });
  await settle(page);
  const { column } = ui(page);

  // The width of the second row, pulled.
  const look = column.locator('[data-appearance]');
  await look.locator('[aria-expanded]').nth(1).click();
  const width = look.locator('[data-value] [data-slot="slider"]').first();
  await width.scrollIntoViewIfNeeded();
  const track = await width.boundingBox();
  if (!track) throw new Error('no slider');
  const y = track.y + track.height / 2;
  await measure(
    page,
    'the width of one of eight rows',
    [track.x + track.width * 0.3, y],
    (i) => [track.x + track.width * 0.3 + (i % 30), y],
  );

  // A color of the gradient, in the picker.
  await column.locator('[data-fill]').scrollIntoViewIfNeeded();
  await column.locator('[data-fill] [data-gradient] [data-color]').click();
  const field = page.getByRole('slider', {
    name: 'Saturation and brightness',
  });
  const box = await field.boundingBox();
  if (!box) throw new Error('no field');
  await measure(
    page,
    'a color in the picker',
    [box.x + box.width / 2, box.y + box.height / 2],
    (i) => [box.x + box.width / 2 - i, box.y + box.height / 2 - (i % 40)],
  );
  await page.keyboard.press('Escape');

  // The end of its line, on the photo.
  await page.keyboard.press('g');
  await expect(page.locator('[data-gradient-line]')).toBeAttached();
  await settle(page);
  const end = await onScreen(page, SIZE, [3000, 3400]);
  await measure(page, 'a gradient’s line on the photo', end, (i) => [
    end[0] + i,
    end[1] - i,
  ]);
});
