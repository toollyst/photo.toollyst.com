import { expect, expectNoCutText, settle, test, ui } from '../fixtures';
import { takePhotoTool } from '../screens/column';
import { photoBox, type XY } from './area-draw';
import { areaByFinger } from './area-finger';
import { maskOf } from './selection';

areaByFinger();

test('the rest of the options rise in a sheet; closed, the tool and its points are there and the photo is where it was', async ({
  page,
}) => {
  const { editor, column } = ui(page);
  await takePhotoTool(page, 'Rectangle');
  await settle(page);
  const place = await photoBox(page);
  const at = async ([x, y]: XY): Promise<XY> => {
    const box = await photoBox(page);
    return [box.left + box.width * x, box.top + box.height * y];
  };
  const pick = async (name: string) => {
    await editor.getByRole('button', { name: /^Tool: / }).tap();
    await page.getByRole('menuitem', { name, exact: true }).tap();
  };
  await pick('Magnetic lasso');
  for (const spot of [
    [0.2, 0.2],
    [0.7, 0.3],
  ] as XY[]) {
    await page.touchscreen.tap(...(await at(spot)));
    await page.waitForTimeout(500);
  }
  const waiting = page.locator('[data-first-point]');
  const count = await waiting.getAttribute('data-pieces');
  expect(Number(count)).toBeGreaterThan(1);

  await editor.getByRole('button', { name: 'Options' }).tap();
  await expect(column).toBeVisible();
  await settle(page);
  await expectNoCutText(page);
  const width = column.getByRole('spinbutton', { name: 'Width' });
  await width.fill('3');
  await column.getByRole('spinbutton', { name: 'Contrast' }).fill('40');
  await column.getByRole('switch', { name: 'Smooth edge' }).tap();
  await column.getByRole('button', { name: 'Done', exact: true }).first().tap();
  await expect(column).toHaveCount(0);
  await settle(page);
  await expect(waiting).toHaveAttribute('data-pieces', String(count));
  await expect(
    editor.getByRole('button', { name: 'Tool: Magnetic lasso' }),
  ).toBeVisible();
  await expect.poll(() => photoBox(page)).toEqual(place);

  // What was set is still, and a ratio holds the next rectangle.
  await editor.getByRole('button', { name: 'Discard points' }).tap();
  await pick('Rectangle');
  await editor.getByRole('button', { name: 'Options' }).tap();
  await settle(page);
  await expect(
    column.getByRole('switch', { name: 'Smooth edge' }),
  ).not.toBeChecked();
  await column
    .getByRole('combobox', { name: 'Its shape' })
    .selectOption({ label: 'Pixels' });
  await column.getByRole('spinbutton', { name: 'Width' }).fill('70');
  await column.getByRole('spinbutton', { name: 'Height' }).fill('30');
  await page.keyboard.press('Escape');
  await column.getByRole('button', { name: 'Done', exact: true }).tap();
  await expect(column).toHaveCount(0);
  await settle(page);
  await page.touchscreen.tap(...(await at([0.4, 0.4])));
  expect((await maskOf(page))?.box?.slice(2)).toEqual([70, 30]);
});
