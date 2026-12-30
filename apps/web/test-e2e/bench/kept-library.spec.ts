import { addLayer, box, call, newCanvas, start } from '../engine/agent';
import { expect, settle, test } from '../fixtures';

/*
 * How long the library's tab takes with 200 things in it, and how long the
 * window is held meanwhile (docs/build/items/S-84.md). Run by hand:
 * `BENCH=1 … --project=bench`.
 */

test.use({ diskProfile: true });

test('200 in the library', async ({ page }) => {
  test.setTimeout(300_000);
  await start(page);
  await newCanvas(page, 400, 300, '#ffffff', 'First');
  const LIBRARY = {
    photoId: null,
    ids: null,
    kinds: null,
    layers: null,
    name: null,
    at: null,
  };
  for (let i = 0; i < 100; i++) {
    const shape = await addLayer(page, 'layer:shape', {
      shape: i % 2 ? 'star' : 'ellipse',
      fill: `#${(0x100000 + i * 90001).toString(16).slice(0, 6)}`,
      placement: box(0.2, 0.2, 0.4, 0.5),
    });
    await call(page, 'libraries', {
      ...LIBRARY,
      action: 'save',
      layers: [shape.stepId],
      name: `Logo ${i + 1}`,
    });
    await call(page, 'remove', { photoId: null, id: shape.stepId });
  }
  for (let i = 0; i < 100; i++) {
    await call(page, 'swatches', {
      photoId: null,
      kind: 'swatch',
      action: 'set',
      id: null,
      name: `Color ${i + 1}`,
      swatch: {
        color: `#${(0x200000 + i * 70001).toString(16).slice(0, 6)}`,
        global: false,
      },
      style: null,
      to: null,
    });
  }
  await call(page, 'libraries', { ...LIBRARY, action: 'save' });
  await start(page);
  await newCanvas(page, 400, 300, '#ffffff', 'Second');
  await settle(page);
  for (const what of ['first', 'again']) {
    await page.keyboard.press('=');
    const tab = page.getByRole('tab', { name: 'Library', exact: true });
    await expect(tab).toBeVisible();
    await page.evaluate(() => {
      const kept: number[] = [];
      Object.assign(window, { kept });
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) kept.push(entry.duration);
      }).observe({ type: 'longtask' });
    });
    const from = Date.now();
    await tab.click();
    const tiles = page.locator('[data-tiles] [data-kept]');
    await expect(tiles).toHaveCount(200);
    const there = Date.now() - from;
    await expect(tiles.nth(8).locator('img')).toBeVisible();
    const seen = Date.now() - from;
    const long = await page.evaluate(
      () => (window as unknown as { kept: number[] }).kept,
    );
    console.log(
      `S-84 ${what}: tiles ${there} ms, their pictures ${seen} ms, long tasks ${JSON.stringify(long.map(Math.round))}`,
    );
    await page.keyboard.press('Escape');
    await expect(tab).toHaveCount(0);
  }
});
