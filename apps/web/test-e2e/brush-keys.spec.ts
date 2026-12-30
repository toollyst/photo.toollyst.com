import { onScreen } from './area-draw';
import { takeBrush } from './brush';
import { expect, test, ui } from './fixtures';
import {
  drawn,
  openWall,
  press,
  retouched,
  setLine,
  takeRetouch,
  WALL,
} from './retouch';

/* What every brush does without leaving the photo (docs/build/items/S-74.md). */

type Page = Parameters<typeof takeBrush>[0];
const line = (page: Page, name: string) =>
  ui(page).column.getByRole('spinbutton', { name, exact: true });

/** Drags with ⌃⌥ held, from the middle of the photo. */
async function sizing(page: Page, dx: number, dy: number, right = false) {
  const [x, y] = await onScreen(page, WALL, [450, 300]);
  await page.mouse.move(x, y);
  await page.keyboard.down('Alt');
  if (!right) await page.keyboard.down('Control');
  const button = right ? 'right' : 'left';
  await page.mouse.down({ button });
  await page.mouse.move(x + dx, y + dy, { steps: 5 });
  await page.mouse.up({ button });
  if (!right) await page.keyboard.up('Control');
  await page.keyboard.up('Alt');
}

for (const [tool, take] of [
  ['the Brush', takeBrush],
  ['Heal', (page: Page) => takeRetouch(page, 'heal')],
] as const) {
  test(`${tool}: numbers are its strength, ⇧[ and ⇧] its softness, a drag both`, async ({
    page,
  }) => {
    await openWall(page);
    await take(page);
    await setLine(page, 'Brush size', 60);
    await setLine(page, 'Softness', 50);
    await page.keyboard.press('4');
    await expect(line(page, 'Strength')).toHaveValue('40');
    await page.keyboard.press('5');
    await expect(line(page, 'Strength')).toHaveValue('45');
    await page.waitForTimeout(700);
    await page.keyboard.press('0');
    await expect(line(page, 'Strength')).toHaveValue('100');
    await page.keyboard.press('Shift+BracketLeft');
    await expect(line(page, 'Softness')).toHaveValue('75');
    await page.keyboard.press('Shift+BracketRight');
    await page.keyboard.press('Shift+BracketRight');
    await expect(line(page, 'Softness')).toHaveValue('25');
    await expect(line(page, 'Brush size')).toHaveValue('60');

    await sizing(page, 80, -60);
    const wide = Number(await line(page, 'Brush size').inputValue());
    expect(wide).toBeGreaterThan(120);
    expect(wide).toBeLessThan(200);
    await expect(line(page, 'Softness')).toHaveValue('45');
    await sizing(page, -80, 60, true);
    await expect(line(page, 'Brush size')).toHaveValue('60');
    await expect(line(page, 'Softness')).toHaveValue('25');
    // None of it painted.
    expect(await retouched(page)).toHaveLength(0);
  });
}

test('⇧ goes on straight from where the last stroke ended', async ({
  page,
}) => {
  await openWall(page);
  for (const take of [takeBrush, (page: Page) => takeRetouch(page, 'dodge')]) {
    await take(page);
    await press(page, WALL, [200, 200]);
    await drawn(page);
    await page.keyboard.down('Shift');
    await press(page, WALL, [600, 400]);
    await page.keyboard.up('Shift');
    await drawn(page);
    const strokes = (await retouched(page)).at(-1)?.strokes ?? [];
    const [x0, y0, x1, y1] = strokes.at(-1)?.points ?? [];
    expect(strokes.at(-1)?.points).toHaveLength(4);
    expect(x0).toBeCloseTo(200 / 900, 2);
    expect(y0).toBeCloseTo(200 / 600, 2);
    expect(x1).toBeCloseTo(600 / 900, 2);
    expect(y1).toBeCloseTo(400 / 600, 2);
  }
});

test('a shape is kept, added again on another photo, and taken away', async ({
  page,
}) => {
  await openWall(page);
  await page.keyboard.press('=');
  await page.getByRole('tab', { name: 'Shapes' }).click();
  await page.getByRole('button', { name: 'Star', exact: true }).click();
  const { column } = ui(page);
  await column.getByRole('button', { name: 'More' }).first().click();
  await page.getByRole('menuitem', { name: 'Keep as my shape' }).click();
  await expect(page.getByText(/is among your shapes/)).toBeVisible();

  await page.reload();
  await openWall(page);
  await page.keyboard.press('=');
  await page.getByRole('tab', { name: 'Shapes' }).click();
  const own = page
    .locator('[data-tiles]')
    .getByRole('button', { name: 'Star', exact: true });
  await expect(own).toHaveCount(2);
  await page.screenshot({ path: 'test-results/own-shapes.png' });
  await own.last().click();
  await drawn(page);
  const [added] = await retouched(page);
  expect(added.kind).toBe('path');
  expect(added.values.path).toBeTruthy();

  await page.keyboard.press('=');
  await page.getByRole('tab', { name: 'Shapes' }).click();
  await own.last().hover();
  await page.getByRole('button', { name: 'Remove Star' }).click();
  await expect(own).toHaveCount(1);
  await page.getByRole('button', { name: 'Undo', exact: true }).last().click();
  await expect(own).toHaveCount(2);
});
