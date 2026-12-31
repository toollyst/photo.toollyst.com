import type { Locator, Page } from '@playwright/test';

import { lookOf, reads } from '../color/look';
import { addLayer, call, photos } from '../engine/agent';
import { expect, notBusy, test, ui } from '../fixtures';
import { focused } from './focused';
import { importFiles, libraryOf } from './library';

/*
 * Where the camera focused, on photos looked at large and in the editor
 * (docs/build/items/N-09.md).
 */

test.use({ diskProfile: true });

const marks = (on: Page | Locator) => on.locator('[data-focus-place]');
const middle = async (of: Locator) => {
  const box = await of.boundingBox();
  if (!box) throw new Error('not there');
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};
const NONE = 'This photo’s file doesn’t say where it was focused.';

/** Three photos, the newest first: one focused near its right, one held upright, one that doesn't say. */
async function three(page: Page) {
  await page.goto('/');
  const size: [number, number] = [2400, 1600];
  await importFiles(page, [
    { name: 'a.jpg', bytes: await focused(page, { size, at: [1680, 640] }) },
    {
      name: 'b.jpg',
      bytes: await focused(page, { size, at: [1200, 400], orientation: 6 }),
    },
    { name: 'c.jpg', bytes: await focused(page, { size }) },
  ]);
}
async function look(page: Page, name: string) {
  await libraryOf(page).press(name).focus();
  await page.keyboard.press('Space');
  await expect(lookOf(page).root).toBeVisible();
  await reads(page, 'fit');
}
const goTo = async (page: Page, name: string) => {
  const shown = lookOf(page).root.getByRole('img', { name, exact: true });
  for (let i = 0; i < 3 && !(await shown.count()); i++) {
    await page.keyboard.press('ArrowRight');
  }
  await expect(shown).toBeVisible();
};

test('A looks closely at what was focused on; the marks stay on the photos, and a file that doesn’t say says so', async ({
  page,
}) => {
  await three(page);
  await look(page, 'a');
  const { root, places } = lookOf(page);
  const at = await middle(places.first());
  await page.keyboard.press('a');
  await reads(page, 'own');
  // At 100 %, in the middle.
  await expect(root.getByRole('button', { name: 'Show it whole' })).toHaveText(
    /100%/,
  );
  await expect(marks(root)).toHaveCount(0);
  await page.keyboard.press('Shift+A');
  await expect(marks(root)).toHaveCount(1);
  const found = await middle(marks(root));
  expect(Math.abs(found.x - at.x)).toBeLessThan(2);
  expect(Math.abs(found.y - at.y)).toBeLessThan(2);
  const size = await marks(root).boundingBox();
  // A twentieth of the photo, one of its pixels to one of the screen's.
  expect(size?.width).toBeCloseTo(120, 0);

  // Whole again: at its share of the photo.
  await page.keyboard.press('z');
  const place = await places.first().boundingBox();
  if (!place) throw new Error('no place');
  const wide = Math.min(place.width, (place.height * 3) / 2);
  await expect
    .poll(async () => (await middle(marks(root))).x)
    .toBeCloseTo(at.x + (0.7 - 0.5) * wide, -1);

  // The one held upright: three quarters across, half down.
  await goTo(page, 'b.jpg');
  await reads(page, 'fit');
  await expect(marks(root)).toHaveCount(1);
  const upright = await marks(root).boundingBox();
  const high = Math.min(place.height, (place.width * 3) / 2);
  const mark = await middle(marks(root));
  expect(Math.abs(mark.x - (at.x + (high * 2) / 3 / 4))).toBeLessThan(3);
  expect(Math.abs(mark.y - at.y)).toBeLessThan(3);
  expect(upright?.width).toBeLessThan(upright?.height ?? 0);

  await goTo(page, 'c.jpg');
  await expect(marks(root)).toHaveCount(0);
  await expect(page.getByText(NONE)).toHaveCount(0);
  await page.keyboard.press('a');
  await expect(page.getByText(NONE)).toBeVisible();
  // Nothing is looked at closely.
  await expect(
    root.getByRole('button', { name: 'Look at 100%' }),
  ).toBeVisible();
});

test('side by side each has its own mark, by the button, and it stays on', async ({
  page,
}) => {
  await three(page);
  await look(page, 'a');
  const { root } = lookOf(page);
  await goTo(page, 'a.jpg');
  const button = root.getByRole('button', { name: 'Where it was focused' });
  await expect(button).toHaveAttribute('aria-pressed', 'false');
  await button.click();
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  await expect(marks(root)).toHaveCount(1);
  await page.keyboard.press('Escape');
  await page.reload();
  await expect(libraryOf(page).press('a')).toBeVisible();
  // All three picked, together.
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('Space');
  await expect(root.locator('[data-look]')).toHaveCount(3);
  await expect(marks(root)).toHaveCount(2);
});

test('in the editor the mark goes with a crop and a turn, and an agent is told', async ({
  page,
}) => {
  await three(page);
  await look(page, 'a');
  await goTo(page, 'a.jpg');
  await page.keyboard.press('Enter');
  await expect(ui(page).stage).toBeVisible();
  await notBusy(page);
  const stage = ui(page).stage;
  const show = async () => {
    await page.keyboard.press('ControlOrMeta+k');
    await page.keyboard.type('Show where it was focused');
    await page
      .getByRole('option', { name: 'Show where it was focused' })
      .click();
  };
  await show();
  await expect(marks(stage)).toHaveCount(1);
  /** Where it is, in shares of the photo. */
  const share = async () => {
    const photo = await stage.boundingBox();
    const at = await middle(marks(stage));
    if (!photo) throw new Error('no photo');
    return [
      (at.x - photo.x) / photo.width,
      (at.y - photo.y) / photo.height,
    ].map((n) => Math.round(n * 100) / 100);
  };
  expect(await share()).toEqual([0.7, 0.4]);
  /** The photo as it comes out: a crop selected shows what it cuts off. */
  const whole = async () => {
    await call(page, 'select', { photoId: null, id: 'source' });
    await notBusy(page);
  };
  await addLayer(page, 'layer:crop', {
    area: { x: 0.5, y: 0, width: 0.5, height: 1 },
  });
  await whole();
  await expect.poll(share).toEqual([0.4, 0.4]);
  await addLayer(page, 'layer:transform', { rotate: 90 });
  await whole();
  await expect.poll(share).toEqual([0.6, 0.4]);
  const [{ photoId: id }] = await photos(page);
  const said = (await call(page, 'get_metadata', { ids: [id] })) as {
    photos: { focus: { sure: boolean; places: { x: number; y: number }[] } }[];
  };
  expect(said.photos[0].focus).toMatchObject({
    sure: true,
    places: [{ x: 0.6, y: 0.4 }],
  });
  await show();
  await expect(marks(stage)).toHaveCount(0);
});
