import type { Page } from '@playwright/test';

import { largeScene } from '../add-sheet';
import { addLayer, call } from '../engine/agent';
import { expect, openWithPicker, settle, test, ui } from '../fixtures';

/*
 * The crop's tools on 24 MP (docs/build/items/S-15.md): what a move of its
 * frame, a corner or the ruler costs the window, and how long the photo
 * takes to be seen whole and, put down, to be drawn at its full size. Not a
 * test: run by hand, alone on the machine, before and after a change.
 *
 *   BENCH=1 bash scripts/e2e-web.sh bench/crop --project=bench
 */

test.beforeEach(() => test.setTimeout(170_000));

const idle = (page: Page) =>
  expect(page.locator('[aria-busy="true"]')).toHaveCount(0, {
    timeout: 120_000,
  });

const at = (sorted: number[], share: number) =>
  sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))];

function tell(what: string, times: number[]) {
  const sorted = [...times].sort((a, b) => a - b);
  const [mid, p95] = [0.5, 0.95].map((share) => at(sorted, share).toFixed(1));
  console.log(
    `S-15 ${what}: median ${mid} ms, p95 ${p95} ms, most ${sorted.at(-1)?.toFixed(1)} ms (${times.length})`,
  );
}

type XY = { x: number; y: number };

/** The window's own work at each of `steps` moves of the pointer, in ms. */
async function dragged(
  page: Page,
  from: XY,
  way: (i: number) => XY,
  steps = 80,
): Promise<number[]> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Performance.enable');
  const worked = async () => {
    const { metrics } = await cdp.send('Performance.getMetrics');
    const of = (what: string) =>
      metrics.find((each) => each.name === what)?.value ?? 0;
    return (
      (of('ScriptDuration') +
        of('LayoutDuration') +
        of('RecalcStyleDuration')) *
      1000
    );
  };
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  const each: number[] = [];
  for (let i = 1; i <= steps; i++) {
    const start = await worked();
    const by = way(i);
    await page.mouse.move(from.x + by.x, from.y + by.y);
    await page.evaluate(
      () => new Promise((next) => requestAnimationFrame(() => next(null))),
    );
    each.push((await worked()) - start);
  }
  await page.mouse.up();
  await idle(page);
  return each;
}

const middle = async (page: Page, what: string): Promise<XY> => {
  const box = await page.locator(what).boundingBox();
  if (!box) throw new Error(`no ${what}`);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};

/** A 24 MP photo as people have them: developed, with a mask, a shape and words. */
async function open(page: Page) {
  await page.goto('/');
  await openWithPicker(page, [await largeScene(page)]);
  await addLayer(page, 'layer:adjust', { exposure: 12, contrast: 10 });
  await addLayer(page, 'layer:adjust', {
    exposure: -20,
    mask: 'ellipse',
    maskArea: { x: 0.3, y: 0.3, width: 0.3, height: 0.3 },
  });
  await addLayer(page, 'layer:shape', {
    placement: { x: 0.6, y: 0.2, width: 0.2, height: 0.2, rotation: 0 },
  });
  await addLayer(page, 'layer:text', { text: 'Sea', position: 'free' });
  await call(page, 'select', { photoId: null, id: 'source', same: null });
  await idle(page);
  await settle(page);
}

test('a move of the frame, a corner and the ruler', async ({ page }) => {
  await open(page);
  await page.keyboard.press('c');
  await settle(page);
  const sway = (i: number) => ({ x: -i * 2, y: -i + Math.sin(i / 5) * 10 });
  tell(
    'a corner of the crop',
    await dragged(page, await middle(page, '[data-crop-handle="4"]'), sway),
  );
  tell(
    'the crop’s frame',
    await dragged(page, await middle(page, '[data-crop-frame]'), (i) => ({
      x: Math.sin(i / 8) * 60,
      y: Math.sin(i / 6) * 40,
    })),
  );
  const ruler = ui(page).column.getByRole('slider', { name: 'Straighten' });
  const box = await ruler.boundingBox();
  if (!box) throw new Error('no ruler');
  tell(
    'the ruler',
    await dragged(
      page,
      { x: box.x + box.width / 2, y: box.y + box.height / 2 },
      (i) => ({ x: Math.sin(i / 10) * 90, y: 0 }),
    ),
  );
  await page.keyboard.press('Escape');
  await page.keyboard.press('Shift+c');
  await settle(page);
  tell(
    'a corner of the perspective crop',
    await dragged(page, await middle(page, '[data-corner="0"]'), (i) => ({
      x: i * 1.5,
      y: i,
    })),
  );
});

test('a cropped photo seen whole, and drawn as it is left', async ({
  page,
}) => {
  await open(page);
  await addLayer(page, 'layer:crop', {
    area: { x: 0.2, y: 0.2, width: 0.6, height: 0.6 },
  });
  await call(page, 'select', { photoId: null, id: 'source', same: null });
  await idle(page);
  const whole: number[] = [];
  const full: number[] = [];
  for (let i = 0; i < 4; i++) {
    let start = Date.now();
    await page.keyboard.press('c');
    // As wide for its height as the photo, and drawn.
    await page.waitForFunction(() => {
      const frame = document.querySelector('[aria-label*="frame"]');
      const on = document.querySelector('[data-whole]');
      return frame && (!on || on.getAttribute('data-whole') === 'drawn');
    });
    await idle(page);
    whole.push(Date.now() - start);
    const frame = await page
      .getByRole('button', { name: /^Crop frame/ })
      .boundingBox();
    if (!frame) throw new Error('no frame');
    await page.mouse.move(frame.x + frame.width / 2, frame.y + 60);
    await page.mouse.down();
    await page.mouse.move(
      frame.x + frame.width / 2 + 9 * (i % 2 ? 1 : -1),
      frame.y + 66,
      {
        steps: 3,
      },
    );
    await page.mouse.up();
    start = Date.now();
    await page.keyboard.press('Escape');
    await idle(page);
    full.push(Date.now() - start);
    await settle(page);
  }
  tell('all of a cropped photo shows', whole);
  tell('put down, drawn at full size', full);
});
