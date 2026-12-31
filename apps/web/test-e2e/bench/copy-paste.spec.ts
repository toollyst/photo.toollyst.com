import { longTasks, watchTasks } from '../color/lut';
import { call, start } from '../engine/agent';
import { expect, openWithPicker, photo, settle, test } from '../fixtures';

/*
 * What copying and pasting cost on a photo of 24 megapixels
 * (docs/build/items/S-93.md). Run by hand: `BENCH=1 … --project=bench`.
 */

test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

test('copy and paste at 24 megapixels', async ({ page }) => {
  test.setTimeout(240_000);
  await start(page);
  await openWithPicker(page, [photo('big.png', 6000, 4000)]);
  await settle(page);
  await call(page, 'select_area', {
    photoId: null,
    kind: 'rect',
    how: 'replace',
    xy: [0.02, 0.02, 0.96, 0.96],
    tolerance: null,
    contiguous: null,
    layerId: null,
    range: null,
    colors: null,
    strokes: null,
    channel: null,
    people: null,
    mask: null,
  });
  await settle(page);
  await watchTasks(page);
  let at = Date.now();
  const since = () => `${Date.now() - at} ms`;
  await page.keyboard.press('ControlOrMeta+c');
  await expect(page.getByText('Copied what is selected').first()).toBeVisible({
    timeout: 60_000,
  });
  console.log('copied', since());
  await expect
    .poll(
      () =>
        page.evaluate(async () => {
          const [item] = await navigator.clipboard.read().catch(() => []);
          return item?.types.join() ?? '';
        }),
      { timeout: 120_000 },
    )
    .toContain('image/png');
  console.log('for other apps', since(), await longTasks(page));
  at = Date.now();
  await page.keyboard.press('ControlOrMeta+v');
  await settle(page);
  console.log('pasted', since(), await longTasks(page));
});
