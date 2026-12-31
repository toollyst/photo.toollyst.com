import { addLayer, call, decode, exported, start } from '../engine/agent';
import { openFromDisk } from '../engine/files/on-disk';
import { idle, reopened } from '../engine/models/kept';
import { expect, pixelPng, settle, test, ui } from '../fixtures';
import { shownOnCrop } from './crop';

/*
 * A cropped, straightened photo opened again the next day
 * (docs/build/items/S-15.md): what was cut off is there to be taken back,
 * and what is laid over the photo is where it was before the crop.
 */

test.use({ diskProfile: true });

const [W, H] = [900, 600];
/** Blocks of 100 px in colors of their own. */
const file = {
  name: 'photo.png',
  mimeType: 'image/png',
  buffer: pixelPng(W, H, (x, y) => {
    const [i, j] = [Math.floor(x / 100), Math.floor(y / 100)];
    return [60 + i * 14, 60 + j * 22, 60 + ((i + j) % 5) * 30];
  }),
};

test('a crop opened again has all that it cut off, and started over the photo is as it was', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await start(page);
  await openFromDisk(page, file);
  await addLayer(page, 'layer:adjust', {
    exposure: 60,
    mask: 'ellipse',
    maskArea: { x: 0.4, y: 0.3, width: 0.3, height: 0.4 },
    maskFeather: 0,
  });
  await settle(page);
  const before = await exported(page);

  // By hand: a square, then five degrees on the ruler.
  await call(page, 'select', { photoId: null, id: 'source', same: null });
  await page.keyboard.press('c');
  const options = ui(page).column.getByRole('region', {
    name: 'Crop',
    exact: true,
  });
  await options.getByRole('button', { name: 'Square' }).click();
  const ruler = options.getByRole('slider', { name: 'Straighten' });
  await ruler.focus();
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowRight');
  await expect(ruler).toHaveAttribute('aria-valuenow', '5');
  await page.keyboard.press('Escape');
  await idle(page);
  const cropped = await exported(page);

  await expect
    .poll(() =>
      page.evaluate(() => {
        const leaving = new Event('beforeunload', { cancelable: true });
        window.dispatchEvent(leaving);
        return !leaving.defaultPrevented;
      }),
    )
    .toBe(true);
  await reopened(page);
  expect((await exported(page)).bytes.equals(cropped.bytes)).toBe(true);

  await page.keyboard.press('c');
  await expect(page.locator('[data-whole="drawn"]')).toBeVisible();
  // Beside the square: photo, not dark.
  for (const x of [0.06, 0.94]) {
    const [color] = await shownOnCrop(page, [[x, 0.5]]);
    expect(Math.min(...color), `at ${x}`).toBeGreaterThan(40);
  }
  await expect(ruler).toHaveAttribute('aria-valuenow', '5');
  await options.getByRole('button', { name: 'Start over' }).click();
  await page.keyboard.press('Escape');
  await idle(page);

  // Its ellipse was turned there and back: as near as numbers are kept.
  const all = Array.from({ length: 60 * 40 }, (_, k): [number, number] => [
    ((k % 60) + 0.5) / 60,
    (Math.floor(k / 60) + 0.5) / 40,
  ]);
  const was = await decode(page, before, all);
  const is = await decode(page, await exported(page), all);
  expect([is.width, is.height]).toEqual([W, H]);
  const apart = is.pixels.filter((color, k) =>
    color.some((value, c) => Math.abs(value - was.pixels[k][c]) > 1),
  );
  expect(apart.length).toBe(0);
});
