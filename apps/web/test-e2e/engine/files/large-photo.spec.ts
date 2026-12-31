import { callTool, expect, photo, test } from '../../fixtures';
import {
  addLayer,
  call,
  colorsAt,
  exported,
  openImage,
  photos,
  pngSize,
  setValues,
  start,
} from '../agent';

/*
 * Large photos: opened smaller where the browser's canvas can't hold them,
 * edited on a preview, saved at full size, and computed again when memory
 * let their pixels go. Ported from large-photo.spec.ts, without its
 * screens.
 */

const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';

test.describe('on an iPhone', () => {
  test.use({ userAgent: IPHONE });

  test('a photo larger than the canvas limit opens smaller and saves at that size', async ({
    page,
  }) => {
    test.slow();
    await start(page);
    // 20 MP: over the 16.7 MP an iPhone canvas holds.
    await openImage(page, photo('huge.png', 5000, 4000));
    expect(await photos(page)).toEqual([
      expect.objectContaining({ width: 4579, height: 3663 }),
    ]);
    await addLayer(page, 'layer:filter', { look: 'bw' });
    expect(pngSize((await exported(page)).bytes)).toEqual({
      width: 4579,
      height: 3663,
    });
  });

  test('a photo within the limit opens at its own size', async ({ page }) => {
    await start(page);
    await openImage(page, photo('fits.png', 4000, 3000));
    expect(await photos(page)).toEqual([
      expect.objectContaining({ width: 4000, height: 3000 }),
    ]);
  });
});

test('pixels let go under a small memory budget are computed again when needed', async ({
  page,
}) => {
  test.slow();
  // A 256 MB device: a budget of 179 MB (70 %); three 12 MP photos with a
  // step each need 288 MB. What goes past it is read back from the disk's
  // scratch (or computed again).
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'deviceMemory', {
      get: () => 0.25,
    });
  });
  await start(page);
  const a = await openImage(page, photo('a.png', 4000, 3000));
  const b = await openImage(page, photo('b.png', 4000, 3000));
  const c = await openImage(page, photo('c.png', 4000, 3000));
  await addLayer(page, 'layer:filter', { look: 'bw' }, null, a);
  const copied = await call(page, 'copy_to_all_photos', { photoId: a });
  expect(copied.photos).toEqual([
    expect.objectContaining({ photoId: b, changed: true }),
    expect.objectContaining({ photoId: c, changed: true }),
  ]);
  // Every photo computes its step, then the first one is asked for again.
  for (const photoId of [a, b, c, a]) {
    // Away from the stripe the photo is orange; the step makes it gray.
    const [[r, g, bl]] = await colorsAt(page, [[0.8, 0.2]], photoId);
    expect(Math.max(r, g, bl) - Math.min(r, g, bl)).toBeLessThanOrEqual(2);
  }
});

test('a large photo is looked at on a smaller copy and saved at full size', async ({
  page,
}) => {
  test.slow();
  await start(page);
  // 12 MP: large enough to be previewed on a smaller copy.
  await openImage(page, photo('wide.png', 4000, 3000));
  const { stepId } = await addLayer(page, 'layer:adjust');
  for (const exposure of [10, 20, 30]) {
    await setValues(page, stepId as string, { exposure });
  }
  // An agent looks at it small; the file is still the photo's full size.
  const looked = await callTool(
    page,
    'render_photo',
    { photoId: null, longestSide: 1024, region: null },
    'ask',
  );
  expect(JSON.parse(looked.text)).toMatchObject({
    shown: { width: 1024, height: 768 },
  });
  expect(pngSize((await exported(page)).bytes)).toEqual({
    width: 4000,
    height: 3000,
  });
});
