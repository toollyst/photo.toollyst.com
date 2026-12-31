import { expect, test } from '../fixtures';
import { importDrawn, libraryOf } from '../home/library';
import { dotOf, lookOf, reads } from './look';

/*
 * Photos looked at on a laptop's screen, two of its pixels to a CSS px
 * (docs/build/items/S-41.md): the browser itself has them, as there.
 */

test.use({
  // Its files are found again by their handles (look.spec.ts).
  diskProfile: true,
  viewport: { width: 1512, height: 982 },
  deviceScaleFactor: 2,
  launchOptions: { args: ['--force-device-scale-factor=2'] },
});

test('at 100% one of the photo’s pixels is one of a dense screen’s', async ({
  page,
}) => {
  await page.goto('/');
  await importDrawn(page, [
    { name: 'IMG_0.png', width: 6000, height: 4000 },
    { name: 'IMG_1.png', width: 4000, height: 6000 },
  ]);
  await libraryOf(page).press('IMG_0').focus();
  await page.keyboard.press('Space');
  await reads(page, 'fit');
  await page.keyboard.press('z');
  await reads(page, 'own');
  const box = await lookOf(page).places.first().boundingBox();
  const { width, height, at } = await dotOf(page);
  // The canvas has the screen's pixels, and the photo's one white pixel is one of them.
  expect(width).toBe(Math.round((box?.width ?? 0) * 2));
  expect(height).toBe(Math.round((box?.height ?? 0) * 2));
  expect(at).toHaveLength(1);
  // On the page's own picture too: nothing between makes it another size.
  const seen = await lookOf(page).place(0).screenshot();
  const white = await page.evaluate(async (data) => {
    const blob = await (await fetch(`data:image/png;base64,${data}`)).blob();
    const picture = await createImageBitmap(blob);
    const canvas = new OffscreenCanvas(picture.width, picture.height);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('no canvas');
    context.drawImage(picture, 0, 0);
    const { width, height } = canvas;
    const pixels = context.getImageData(0, 0, width, height).data;
    let count = 0;
    for (let y = height / 2 - 30; y < height / 2 + 30; y++) {
      for (let x = Math.round(width / 2) - 30; x < width / 2 + 30; x++) {
        if (pixels[(Math.round(y) * width + x) * 4] > 190) count += 1;
      }
    }
    return count;
  }, seen.toString('base64'));
  expect(white).toBe(1);
  // Side by side as well.
  await page.keyboard.press('c');
  await reads(page, 'own');
  expect((await dotOf(page, 0)).at).toHaveLength(1);
  expect((await dotOf(page, 1)).at).toHaveLength(1);
});
