import type { Page } from '@playwright/test';
import { drag, penOn, press, spot, undo } from '../design/pen';
import { start } from '../engine/agent';
import { expect, stubPaper, test, ui } from '../fixtures';
import { undos } from '../masks/mask';
import { retouched } from '../retouch/retouch';

/*
 * A length, an angle and a radius measured by a drag, moved by their
 * places, and written at a scale told by a length known
 * (docs/build/items/S-59.md).
 */

async function open(page: Page) {
  await stubPaper(page);
  await start(page);
  await penOn(page, null);
  await page.keyboard.press('Shift+D');
  await expect(
    page.getByRole('button', { name: 'Measure on the photo' }),
  ).toBeVisible();
}
const all = async (page: Page) =>
  (await retouched(page))
    .filter(({ kind }) => kind === 'dimension')
    .map(({ values }) => values);
const way = (page: Page, name: string) =>
  ui(page).column.locator(`[data-way="${name}"]`);
const px = (line: unknown) => {
  const { x1, y1, x2, y2 } = line as Record<string, number>;
  return [x1 * 1200, y1 * 800, x2 * 1200, y2 * 800].map(Math.round);
};
const near = (a: readonly number[], b: readonly number[]) => {
  for (const [i, n] of a.entries()) expect(Math.abs(n - b[i])).toBeLessThan(3);
};
const trueLength = (page: Page) =>
  ui(page).column.getByRole('textbox', { name: 'True length' });

test('a length, an angle and a radius by a drag, each a layer and an undo', async ({
  page,
}) => {
  await open(page);
  const before = await undos(page);
  await drag(page, [
    [200, 200],
    [600, 200],
  ]);
  await expect.poll(async () => (await all(page)).length).toBe(1);
  const [length] = await all(page);
  near(px(length.line), [200, 200, 600, 200]);
  expect(await undos(page)).toBe(before + 1);
  await expect(trueLength(page)).toHaveValue(/^(399|40[01])/);

  await way(page, 'angular').click();
  await drag(page, [
    [300, 600],
    [600, 600],
  ]);
  // The second side follows the hand.
  await page.mouse.move(...(await spot(page, [300, 400])));
  await expect(page.locator('[data-dimension-preview]')).toHaveAttribute(
    'data-dimension-preview',
    /^(89|90|91)°$/,
  );
  await press(page, [300, 400]);
  await expect.poll(async () => (await all(page)).length).toBe(2);

  await way(page, 'radial').click();
  // A press at each place is as good as a drag.
  await press(page, [900, 400]);
  await press(page, [1000, 400]);
  await expect.poll(async () => (await all(page)).length).toBe(3);
  expect(
    (await all(page)).map(({ dimension }) => dimension ?? 'linear'),
  ).toEqual(['linear', 'angular', 'radial']);
  expect(await undos(page)).toBe(before + 3);
  await undo(page);
  await expect.poll(async () => (await all(page)).length).toBe(2);

  // One begun is called off by Escape, the tool still in hand.
  await press(page, [900, 400]);
  await page.keyboard.press('Escape');
  await press(page, [100, 100]);
  expect(await all(page)).toHaveLength(2);
});

test('its places are dragged, its line pulled out, and the arrow keys move an end', async ({
  page,
}) => {
  await open(page);
  await drag(page, [
    [200, 400],
    [600, 400],
  ]);
  await expect(page.locator('[data-line-end]')).toHaveCount(2);
  const before = await undos(page);
  await drag(page, [
    [600, 400],
    [800, 400],
  ]);
  await expect
    .poll(async () => px((await all(page))[0].line)[2])
    .toBeGreaterThan(796);
  expect(await undos(page)).toBe(before + 1);
  // The line itself, between its middle and an end, moves both.
  await drag(page, [
    [350, 400],
    [350, 500],
  ]);
  near(px((await all(page))[0].line), [200, 500, 800, 500]);
  // Its middle is pulled up, away from what it measures.
  await drag(page, [
    [500, 500],
    [500, 420],
  ]);
  const { offset } = (await all(page))[0];
  expect(Math.abs(Number(offset) - 10)).toBeLessThan(0.6);
  await page.locator('[data-line-end="end"]').focus();
  await page.keyboard.press('Shift+ArrowRight');
  expect(px((await all(page))[0].line)[2]).toBeGreaterThan(808);
});

test('a length known in truth sets the scale of all that is measured, and of what is next', async ({
  page,
}) => {
  await open(page);
  await drag(page, [
    [200, 200],
    [600, 200],
  ]);
  await drag(page, [
    [200, 300],
    [400, 300],
  ]);
  await expect.poll(async () => (await all(page)).length).toBe(2);
  await ui(page).column.getByRole('combobox', { name: 'Units' }).click();
  await page.getByRole('option', { name: 'cm', exact: true }).click();
  await trueLength(page).fill('105');
  await trueLength(page).press('Enter');
  await drag(page, [
    [200, 500],
    [600, 500],
  ]);
  await expect.poll(async () => (await all(page)).length).toBe(3);
  await expect(trueLength(page)).toHaveValue(/^(209|21[01])/);
  const [, second, third] = await all(page);
  expect(second.unit).toBe('cm');
  expect(third.unit).toBe('cm');
  expect(third.scale).toBe(second.scale);
});
