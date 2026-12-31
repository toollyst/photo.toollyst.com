import { detailAt } from '../engine/areas/looked';
import { expect, openWithPicker, settle, test, ui } from '../fixtures';
import { addByTyping, steps } from '../screens/add-sheet';
import { onPhoto } from '../screens/column';
import {
  blurred,
  centerOf,
  dragBy,
  dragTo,
  drawn,
  held,
  partButton,
  photoBox,
  squares,
  undo,
} from './blur';

/*
 * The tools a blur's pins and lines are put on the photo with (docs/build/
 * items/S-16.md, criterion 2), in hand and not.
 */

test.describe.configure({ timeout: 90_000 });

test('pins: a press keeps what is there sharp at once, and drags the pin on; those there stay to be dragged', async ({
  page,
}) => {
  await page.goto('/');
  await openWithPicker(page, [squares(900, 600)]);
  await addByTyping(page, 'field blur');
  await settle(page);
  const id = (await steps(page)).at(-1)?.stepId ?? '';
  const pins = async () => (await held(page, id)).pins;
  const pin = (number: number) =>
    ui(page).stage.getByRole('button', { name: new RegExp(`^Pin ${number}:`) });
  // Put on by the sheet, the tool is in hand, and its own pin is there.
  await expect(partButton(page, 'Place pins')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(pin(1)).toBeVisible();

  const at = await onPhoto(page, 0.2, 0.3);
  await page.mouse.click(at.x, at.y);
  expect(await pins()).toHaveLength(2);
  const [, put] = await pins();
  expect(put.blur).toBe(0);
  expect(put.x).toBeCloseTo(0.2, 2);
  expect(put.y).toBeCloseTo(0.3, 2);
  await expect(pin(2)).toBeFocused();
  await drawn(page);
  const [sharp, blurry] = await detailAt(
    page,
    [
      [0.2, 0.3],
      [0.5, 0.5],
    ],
    4,
  );
  expect(sharp).toBeGreaterThan(100);
  expect(blurry).toBeLessThan(sharp / 2);

  // Pressed and dragged on in one press: one undo.
  const from = await onPhoto(page, 0.7, 0.2);
  const to = await onPhoto(page, 0.8, 0.8);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 6 });
  await page.mouse.up();
  let third = (await pins())[2];
  expect(third.x).toBeCloseTo(0.8, 2);
  expect(third.y).toBeCloseTo(0.8, 2);
  // The first is dragged with the tool in hand still.
  await dragTo(page, pin(1), 0.45, 0.7);
  expect((await pins())[0].x).toBeCloseTo(0.45, 2);
  // How much of the one looked at, in the column.
  const { column } = ui(page);
  await pin(3).focus();
  const amount = column.getByRole('spinbutton', { name: 'Pin blur' });
  await expect(amount).toHaveValue('0');
  await amount.fill('40');
  await amount.press('Enter');
  await expect.poll(async () => (await pins())[2].blur).toBe(40);
  third = (await pins())[2];
  await partButton(page, 'Remove pin 3').click();
  await expect.poll(async () => (await pins()).length).toBe(2);
  // The amount, the pin gone, the first moved, the third put: one undo each.
  await undo(page);
  await expect.poll(async () => (await pins())[2]).toEqual(third);
  await undo(page);
  await undo(page);
  await undo(page);
  await expect.poll(async () => (await pins()).length).toBe(2);
  expect((await pins())[0]).toMatchObject({ x: 0.5, y: 0.5 });

  // Put down, a press on the photo puts nothing.
  await page.keyboard.press('Escape');
  await expect(partButton(page, 'Place pins')).toHaveAttribute(
    'aria-pressed',
    'false',
  );
  const box = await photoBox(page);
  await page.mouse.click(box.x + box.width * 0.6, box.y + box.height * 0.2);
  expect(await pins()).toHaveLength(2);
});

test('pins by the keys: a cross, Enter, then the pin itself', async ({
  page,
}) => {
  const id = await blurred(page, squares(900, 600), { method: 'field' });
  await partButton(page, 'Place pins').click();
  const surface = page.locator('[data-place-surface]');
  await expect(surface).toBeFocused();
  await expect(surface).toHaveAccessibleName(/put a pin there\..*Enter/);
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('[data-place-cross]')).toBeVisible();
  for (let i = 0; i < 10; i++) await page.keyboard.press('Shift+ArrowLeft');
  await page.keyboard.press('Enter');
  const { pins } = await held(page, id);
  expect(pins).toHaveLength(2);
  expect(pins[1].x).toBeCloseTo(0.3, 2);
  expect(pins[1].blur).toBe(0);
  // Another way to blur: the tool is for pins, and is put down.
  await ui(page).column.locator('[data-method="iris"]').click();
  await expect(surface).toHaveCount(0);
});

test('lines: drawn where nothing is, bent, made round and taken away; a press alone draws none', async ({
  page,
}) => {
  await page.goto('/');
  await openWithPicker(page, [squares(900, 600)]);
  await addByTyping(page, 'path blur');
  await settle(page);
  const id = (await steps(page)).at(-1)?.stepId ?? '';
  const lines = async () => (await held(page, id)).path;
  const point = (subpath: number, index: number) =>
    page.locator(`[data-point="${subpath}-${index}"]`);
  await expect(partButton(page, 'Draw lines')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(point(0, 0)).toBeVisible();

  const from = await onPhoto(page, 0.3, 0.8);
  await page.mouse.click(from.x, from.y);
  expect(await lines()).toHaveLength(1);
  const to = await onPhoto(page, 0.7, 0.9);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 6 });
  await page.mouse.up();
  let [, drawnLine] = await lines();
  expect(drawnLine.points).toHaveLength(2);
  expect(drawnLine.points[0].x).toBeCloseTo(0.3, 2);
  expect(drawnLine.points[1].y).toBeCloseTo(0.9, 2);

  // Its end is the point looked at: round, and a corner again, by the buttons.
  await partButton(page, 'Make it round').click();
  [, drawnLine] = await lines();
  expect(drawnLine.points[1].in).toBeTruthy();
  await partButton(page, 'Make it a corner').click();
  [, drawnLine] = await lines();
  expect(drawnLine.points[1].in ?? null).toBeNull();
  // An end there already is dragged with the tool in hand.
  await dragBy(page, point(0, 1), 0, -60);
  expect((await lines())[0].points[1].y).toBeLessThan(0.45);
  // A line of two goes with a point of it, the last never.
  await point(1, 1).focus();
  await partButton(page, 'Remove point').click();
  await expect.poll(async () => (await lines()).length).toBe(1);
  await point(0, 0).focus();
  await expect(partButton(page, 'Remove point')).toBeDisabled();
  await undo(page);
  await expect.poll(async () => (await lines()).length).toBe(2);
  await undo(page);
  await undo(page);
  await undo(page);
  await undo(page);
  await expect.poll(async () => (await lines()).length).toBe(1);

  // Behind only: a head where each goes to.
  const before = await centerOf(point(0, 1));
  await ui(page).column.getByRole('switch', { name: 'Centered' }).click();
  expect(await centerOf(point(0, 1))).toEqual(before);
});
