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

test('text placed anywhere gets a box that hugs it and moves it', async ({
  page,
}) => {
  const { settingsPanel, stepsPanel, canvas } = ui(page);
  const box = canvas.getByRole('button', { name: /^Add Text to Photo box/ });
  // Nine fixed positions have no box.
  await expect(box).toHaveCount(0);
  await expect(
    settingsPanel.getByRole('spinbutton', { name: 'Size' }),
  ).toBeVisible();

  await settingsPanel
    .getByRole('combobox', { name: 'Position' })
    .selectOption('Anywhere');
  await expect(box).toBeVisible();
  // The box sets the size and place, so those fields step aside.
  await expect(
    settingsPanel.getByRole('spinbutton', { name: 'Size' }),
  ).toHaveCount(0);
  await expect(
    settingsPanel.getByRole('spinbutton', { name: 'Margin' }),
  ).toHaveCount(0);
  // One line of text: a wide box, not the 60% × 20% one it starts from.
  const drawn = await box.boundingBox();
  if (!drawn) throw new Error('no box');
  expect(drawn.width / drawn.height).toBeGreaterThan(1.5);
  expect(drawn.width / drawn.height).toBeLessThan(4.8);

  // A box behind the text shows where the text sits: it fills the height of
  // the 20% tall box starting 40% down, so just below its top edge is blue.
  await settingsPanel
    .getByRole('textbox', { name: 'Box behind text hex' })
    .fill('1450dc');
  await stepsPanel.getByRole('button', { name: /^Output/ }).click();
  expect(
    await outputPixels(page, [
      [0.5, 0.416],
      [0.05, 0.05],
    ]),
  ).toEqual([BLUE, PHOTO]);

  // Twice Shift+Down moves it 20% down.
  await stepsPanel.getByRole('button', { name: /^Add Text to Photo/ }).click();
  await box.focus();
  await page.keyboard.press('Shift+ArrowDown');
  await page.keyboard.press('Shift+ArrowDown');
  await expect
    .poll(async () =>
      Number(
        await settingsPanel
          .getByRole('spinbutton', { name: 'Box top' })
          .inputValue(),
      ),
    )
    .toBeCloseTo(60, 0);
  await stepsPanel.getByRole('button', { name: /^Output/ }).click();
  expect(
    await outputPixels(page, [
      [0.5, 0.616],
      [0.5, 0.416],
    ]),
  ).toEqual([BLUE, PHOTO]);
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
