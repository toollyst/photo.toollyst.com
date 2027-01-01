import type { Page } from '@playwright/test';
import { expect, test, ui } from '../fixtures';
import type { XY } from '../selection/area-draw';
import { apart, keepPicture } from '../selection/area-work';
import { selectArea } from '../selection/selection';
import {
  drawn,
  openPixels,
  type Rgb,
  retouched,
  setLine,
  shownAt,
  stroke,
  strokesOver,
  takeRetouch,
} from './retouch';

/* The brush that rubs by hand (docs/build/items/N-24.md): smudge, blur, sharpen. */

const SIZE: XY = [2400, 1600];
/** Red on the left, blue on the right, each with lines as soft as a lens has them. */
const halves = (x: number, y: number): Rgb => {
  const line = 20 + 20 * Math.sin((y / 8) * Math.PI);
  return x < 1200 ? [170 + line, 40, 40] : [40, 40 + line, 170];
};
const open = (page: Page) => openPixels(page, SIZE, halves, 'halves.png');

/** Places all over what was rubbed. */
const PLACES: XY[] = Array.from({ length: 300 }, (_, i) => [
  900 + (i % 30) * 21,
  610 + Math.floor(i / 30) * 38,
]);
/** How far two lists of colors are apart where all but one in twenty are nearer. */
const mostlyApart = (a: readonly number[][], b: readonly number[][]) => {
  const far = a.map((color, i) =>
    Math.max(...color.map((n, c) => Math.abs(n - b[i][c]))),
  );
  return far.sort((x, y) => x - y)[Math.floor(far.length * 0.95)];
};

for (const mode of ['smudge', 'blur', 'sharpen'] as const) {
  test(`${mode} shows under the hand as the photo is drawn with it`, async ({
    page,
  }) => {
    await open(page);
    const before = await shownAt(page, SIZE, PLACES);
    await takeRetouch(page, 'rub');
    await ui(page).column.locator(`[data-rub="${mode}"]`).click();
    await setLine(page, 'Brush size', 300);
    await setLine(page, 'Strength', 70);
    await stroke(
      page,
      SIZE,
      [
        [1000, 800],
        [1250, 780],
        [1420, 820],
      ],
      { hold: true, steps: 12 },
    );
    const live = await shownAt(page, SIZE, PLACES);
    await page.mouse.up();
    await page.mouse.move(2, 2);
    await drawn(page);
    const after = await shownAt(page, SIZE, PLACES);
    // The ring and its cross are seen over the live one.
    expect(mostlyApart(live, after)).toBeLessThanOrEqual(6);
    if (mode !== 'sharpen') {
      expect(mostlyApart(before, after)).toBeGreaterThan(12);
    }
    const [{ kind, strokes }, ...more] = await retouched(page);
    expect(more).toHaveLength(0);
    expect(kind).toBe('rub');
    expect(strokes).toMatchObject([{ rub: mode, strength: 70 }]);
  });
}

test('⌥ smudges with the color, and sharpens instead of blurring; X takes back to the pixel', async ({
  page,
}) => {
  await open(page);
  await keepPicture(page, 'before');
  await takeRetouch(page, 'rub');
  await setLine(page, 'Brush size', 200);
  await page.keyboard.down('Alt');
  await stroke(page, SIZE, [
    [400, 400],
    [600, 420],
  ]);
  await ui(page).column.locator('[data-rub="blur"]').click();
  await stroke(page, SIZE, [
    [400, 1000],
    [600, 1020],
  ]);
  await page.keyboard.up('Alt');
  await stroke(page, SIZE, [
    [1800, 1000],
    [1900, 1020],
  ]);
  await drawn(page);
  const [{ strokes }] = await retouched(page);
  expect(strokes).toMatchObject([
    { rub: 'smudge', color: '#ffffff' },
    { rub: 'sharpen' },
    { rub: 'blur' },
  ]);
  expect(strokes[1]).not.toHaveProperty('color');

  await page.keyboard.press('x');
  await setLine(page, 'Brush size', 500);
  await stroke(page, SIZE, [
    [380, 380],
    [640, 430],
  ]);
  await expect(strokesOver(page)).toHaveCount(0, { timeout: 30_000 });
  await drawn(page);
  await keepPicture(page, 'after');
  const { box } = await apart(page, 'before', 'after');
  // What was blurred lower down is there still.
  expect(box?.[1]).toBeGreaterThan(700);
});

test('a stroke that is on the photo is rubbed another way, each change one undo', async ({
  page,
}) => {
  await open(page);
  await takeRetouch(page, 'rub');
  await setLine(page, 'Brush size', 200);
  await stroke(page, SIZE, [
    [1100, 800],
    [1400, 800],
  ]);
  await drawn(page);
  const { column } = ui(page);
  await column.locator('[data-stroke-scope="this"]').click();
  await setLine(page, 'Strength', 90);
  await column.locator('[data-rub="blur"]').click();
  const now = async () => (await retouched(page))[0].strokes[0];
  await expect.poll(now).toMatchObject({ rub: 'blur', strength: 90 });
  await column.locator('[data-rub="smudge"]').click();
  await column.locator('[data-rub-ink]').click();
  await expect.poll(now).toMatchObject({ rub: 'smudge', color: '#ffffff' });
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(now).not.toHaveProperty('color');
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(now).toMatchObject({ rub: 'blur', strength: 90 });
});

test('only what is selected is rubbed', async ({ page }) => {
  await open(page);
  await keepPicture(page, 'before');
  await selectArea(page, { kind: 'rect', xy: [0.5, 0.25, 0.25, 0.5] });
  await takeRetouch(page, 'rub');
  await setLine(page, 'Brush size', 300);
  await stroke(page, SIZE, [
    [1000, 800],
    [1400, 800],
  ]);
  await expect.poll(async () => (await retouched(page)).length).toBe(1);
  await drawn(page);
  await keepPicture(page, 'after');
  const seen = await apart(page, 'before', 'after', [1200, 400, 1800, 1200]);
  expect(seen.count).toBeGreaterThan(5000);
  expect(seen.outside).toBe(0);
});
