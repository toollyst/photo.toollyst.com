import {
  expect,
  openWithPicker,
  outputPixels,
  solidPhoto,
  test,
  ui,
} from './fixtures';

const PHOTO: [number, number, number] = [220, 120, 60];
const BLUE: [number, number, number] = [20, 80, 220];

test.beforeEach(async ({ page }) => {
  await page.goto('/tools/add-text');
  await openWithPicker(page, [solidPhoto('photo.png', 320, 200, PHOTO)]);
});

const boxValue = async (page: import('@playwright/test').Page, name: string) =>
  Number(
    await ui(page)
      .settingsPanel.getByRole('spinbutton', { name, exact: true })
      .inputValue(),
  ) / 100;

test('text anywhere gets a box that hugs it, starting where the text was', async ({
  page,
}) => {
  const { settingsPanel, stepsPanel, canvas } = ui(page);
  const box = canvas.getByRole('button', { name: /^Add Text to Photo box/ });
  // Text in a fixed spot has a box too, where it is drawn.
  await expect(box).toBeVisible();
  await expect(
    settingsPanel.getByRole('spinbutton', { name: 'Size' }),
  ).toBeVisible();
  const before = await box.boundingBox();
  if (!before) throw new Error('no box');

  await settingsPanel
    .getByRole('combobox', { name: 'Position' })
    .selectOption('Anywhere');
  // The box sets the size and place, so those fields step aside.
  await expect(
    settingsPanel.getByRole('spinbutton', { name: 'Size' }),
  ).toHaveCount(0);
  await expect(
    settingsPanel.getByRole('spinbutton', { name: 'Margin' }),
  ).toHaveCount(0);
  // It stays where the text was, not in the middle of the photo.
  const drawn = await box.boundingBox();
  if (!drawn) throw new Error('no box');
  expect(Math.abs(drawn.x - before.x)).toBeLessThan(3);
  expect(Math.abs(drawn.y - before.y)).toBeLessThan(3);
  expect(Math.abs(drawn.width - before.width)).toBeLessThan(3);
  // One line of text: a wide box.
  expect(drawn.width / drawn.height).toBeGreaterThan(1.5);
  expect(drawn.width / drawn.height).toBeLessThan(4.8);

  // A box behind the text shows where the text sits: just inside its top edge.
  await settingsPanel
    .getByRole('textbox', { name: 'Box behind text hex' })
    .fill('1450dc');
  const top = await boxValue(page, 'Box top');
  const height = await boxValue(page, 'Box height');
  await stepsPanel.getByRole('button', { name: /^Output/ }).click();
  expect(
    await outputPixels(page, [
      [0.5, top + height * 0.08],
      [0.05, 0.05],
    ]),
  ).toEqual([BLUE, PHOTO]);

  // Twice Shift+Up moves it 20% up.
  await stepsPanel.getByRole('button', { name: /^Add Text to Photo/ }).click();
  await box.focus();
  await page.keyboard.press('Shift+ArrowUp');
  await page.keyboard.press('Shift+ArrowUp');
  await expect.poll(() => boxValue(page, 'Box top')).toBeCloseTo(top - 0.2, 2);
  await stepsPanel.getByRole('button', { name: /^Output/ }).click();
  expect(
    await outputPixels(page, [
      [0.5, top - 0.2 + height * 0.08],
      [0.5, top + height * 0.08],
    ]),
  ).toEqual([BLUE, PHOTO]);
});

test('dragging text in a fixed spot places it by hand from there', async ({
  page,
}) => {
  const { settingsPanel, canvas } = ui(page);
  const position = settingsPanel.getByRole('combobox', { name: 'Position' });
  await position.selectOption('Top left');
  const box = canvas.getByRole('button', { name: /^Add Text to Photo box/ });
  const start = await box.boundingBox();
  if (!start) throw new Error('no box');
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
  await page.mouse.down();
  await page.mouse.move(
    start.x + start.width / 2 + 40,
    start.y + start.height / 2 + 30,
    { steps: 6 },
  );
  await page.mouse.up();

  await expect(position).toHaveValue('free');
  const moved = await box.boundingBox();
  if (!moved) throw new Error('no box');
  // Moved by the drag, the same size: it started where the text was.
  expect(Math.abs(moved.x - start.x - 40)).toBeLessThan(4);
  expect(Math.abs(moved.y - start.y - 30)).toBeLessThan(4);
  expect(Math.abs(moved.width - start.width)).toBeLessThan(3);

  // One undo puts it back in its spot.
  await page.keyboard.press('ControlOrMeta+z');
  await expect(position).toHaveValue('top-left');
});

test('a corner resizes placed text in proportion', async ({ page }) => {
  const { settingsPanel, canvas } = ui(page);
  await settingsPanel
    .getByRole('combobox', { name: 'Position' })
    .selectOption('Anywhere');
  const box = canvas.getByRole('button', { name: /^Add Text to Photo box/ });
  const start = await box.boundingBox();
  if (!start) throw new Error('no box');
  // Pull the bottom-right corner out by half the box's width.
  const corner = { x: start.x + start.width, y: start.y + start.height };
  await page.mouse.move(corner.x, corner.y);
  await page.mouse.down();
  await page.mouse.move(corner.x + start.width / 2, corner.y, { steps: 6 });
  await page.mouse.up();

  await expect
    .poll(async () => (await box.boundingBox())?.width ?? 0)
    .toBeGreaterThan(start.width * 1.3);
  const grown = await box.boundingBox();
  if (!grown) throw new Error('no box');
  // The text keeps its shape: only corners resize, and in proportion.
  expect(grown.width / grown.height).toBeCloseTo(start.width / start.height, 1);
});
