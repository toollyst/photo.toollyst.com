import { colorsAt, decode, exported, start } from '../engine/agent';
import { expect, stubPaper, test, ui } from '../fixtures';
import { undos } from '../masks/mask';
import {
  BLUE,
  GREEN,
  marks,
  painted,
  pickColor,
  pour,
  RED,
  rgb,
  share,
  spaces,
  TL,
  TR,
  way,
  withLines,
} from './paint-bucket';
import { drag, editing, penOn, SIZE, undo } from './pen';

/*
 * A gradient or a pattern poured into the spaces of a drawing by hand
 * (docs/build/items/S-95.md).
 */

test.beforeEach(async ({ page }) => {
  await stubPaper(page);
  await start(page);
  await penOn(page, null);
  await withLines(page);
  await page.keyboard.press('Shift+K');
  await expect(spaces(page)).toHaveAttribute('data-bucket', '4');
});

type Colors = readonly number[];
/** How far apart two colors are, in their channel that is furthest. */
const apart = (a: Colors, b: Colors) =>
  Math.max(...a.map((value, i) => Math.abs(value - b[i])));

test('a gradient goes from edge to edge of a space, follows it as its lines move, and is picked up and saved', async ({
  page,
}) => {
  const { column } = ui(page);
  await pickColor(page, RED);
  await column.locator('[data-kind="gradient"]').click();
  await column.locator('[data-color]').nth(1).click();
  const hex = page.locator('[data-color-picker]').getByLabel('HEX');
  await hex.fill(BLUE);
  await hex.press('Enter');
  await page.keyboard.press('Escape');
  const angle = column.getByRole('spinbutton', { name: 'Angle' });
  await angle.fill('0');
  await angle.press('Enter');
  const before = await undos(page);
  await pour(page, TL);
  await expect.poll(() => marks(page, 'fills')).toBe(1);
  expect(await undos(page)).toBe(before + 1);

  /** The colors just in from the left and the right of a space, and in its middle. */
  const across = (left: number, right: number) =>
    share([
      [left + 8, 300],
      [(left + right) / 2, 300],
      [right - 8, 300],
    ]);
  const isAcross = async (left: number, right: number) => {
    const [from, middle, to] = await colorsAt(page, across(left, right));
    const half = rgb(RED).map((value, i) => (value + rgb(BLUE)[i]) / 2);
    return Math.max(
      apart(from, rgb(RED)),
      apart(middle, half),
      apart(to, rgb(BLUE)),
    );
  };
  // 8 px of 400 along it, and a line's softness.
  await expect.poll(() => isAcross(200, 600)).toBeLessThan(10);

  // Picked up whole, and poured elsewhere: across that space.
  await column.locator('[data-kind="solid"]').click();
  await pickColor(page, GREEN);
  await page.keyboard.down('Alt');
  await pour(page, TL);
  await page.keyboard.up('Alt');
  await expect(column.locator('[data-kind="gradient"]')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await pour(page, TR);
  await expect.poll(() => isAcross(600, 1000)).toBeLessThan(10);

  // The file drawn as vectors is the same.
  const places = [...across(200, 600), ...across(600, 1000)];
  const shown = await colorsAt(page, places);
  const svg = await decode(
    page,
    await exported(page, { format: 'svg' }),
    places,
  );
  svg.pixels.forEach((pixel, i) => {
    expect(apart(pixel.slice(0, 3), shown[i])).toBeLessThanOrEqual(2);
  });

  // The line between them to the left: each goes across what its space is.
  await page.keyboard.press('a');
  await expect.poll(editing(page).count).toBe(8);
  for (const y of [150, 650]) {
    await drag(page, [
      [600, y],
      [400, y],
    ]);
  }
  await expect.poll(() => isAcross(200, 400)).toBeLessThan(16);
  await expect.poll(() => isAcross(400, 1000)).toBeLessThan(10);
});

test('a pattern in two colors, poured over by a color, and back by one undo each', async ({
  page,
}) => {
  const { column } = ui(page);
  await pickColor(page, RED);
  await column.locator('[data-kind="pattern"]').click();
  await column.locator('[data-pattern="grid"]').click();
  await column.locator('[data-color]').nth(1).click();
  const hex = page.locator('[data-color-picker]').getByLabel('HEX');
  await hex.fill(GREEN);
  await hex.press('Enter');
  await page.keyboard.press('Escape');
  await pour(page, TL);
  await expect.poll(() => marks(page, 'fills')).toBe(1);
  expect((await painted(page))?.values.fills).toMatchObject([
    { color: RED, fill: { fillStyle: 'pattern', fillPattern: 'grid' } },
  ]);
  /** The colors of a square of places in the space, each once. */
  const seen = async () => {
    const places = Array.from({ length: 900 }, (_, i): [number, number] => [
      300 + 2 * (i % 30),
      260 + 2 * Math.floor(i / 30),
    ]);
    const all = await colorsAt(page, share(places));
    return [RED, GREEN].map(
      (color) => all.filter((each) => apart(each, rgb(color)) < 3).length > 20,
    );
  };
  await expect.poll(seen).toEqual([true, true]);
  // Outside the space, nothing.
  const [beside] = await colorsAt(page, share([[1100, 300]]));
  expect(apart(beside, rgb(RED))).toBeGreaterThan(50);
  expect(SIZE[0]).toBeGreaterThan(1100);

  await column.locator('[data-kind="solid"]').click();
  await pour(page, TL);
  await expect.poll(() => colorsAt(page, share([TL]))).toEqual([rgb(RED)]);
  await undo(page);
  await expect.poll(seen).toEqual([true, true]);
  // The way that empties takes it away as it does a color.
  await way(page, 'clear').click();
  await pour(page, TL);
  await expect.poll(() => marks(page, 'fills')).toBe(0);
});
