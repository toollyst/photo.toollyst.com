import type { Page } from '@playwright/test';

import {
  expect,
  openWithPicker,
  outputPixels,
  solidPhoto,
  test,
  ui,
} from './fixtures';

const PHOTO: [number, number, number] = [90, 90, 90];
const RED: [number, number, number] = [239, 68, 68];

/** The picture the tools draw on, in page pixels. */
async function picture(page: Page) {
  const area = await page
    .getByRole('application', { name: /^(Click|Drag) to/ })
    .boundingBox();
  if (!area) throw new Error('no drawing area');
  return {
    at: (x: number, y: number) => ({
      x: area.x + area.width * x,
      y: area.y + area.height * y,
    }),
  };
}

/** Drags across the picture from one point to another, in 0–1 units. */
async function drag(
  page: Page,
  from: [number, number],
  to: [number, number],
  steps = 10,
) {
  const { at } = await picture(page);
  const start = at(...from);
  const end = at(...to);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y, { steps });
  await page.mouse.up();
}

async function pixel(page: Page, x: number, y: number) {
  await ui(page)
    .stepsPanel.getByRole('button', { name: /^Output/ })
    .click();
  const [rgb] = await outputPixels(page, [[x, y]]);
  return rgb;
}

const near = (rgb: number[], expected: number[], within = 4) =>
  rgb.every((value, i) => Math.abs(value - expected[i]) <= within);

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await openWithPicker(page, [solidPhoto('photo.png', 400, 300, PHOTO)]);
});

test('the toolbar picks a tool by click or key, and Escape goes back to Move', async ({
  page,
}) => {
  const tools = page.getByRole('toolbar', { name: 'Canvas tools' });
  const pressed = (name: string) =>
    expect(tools.getByRole('button', { name })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  await pressed('Move and select');
  await tools.getByRole('button', { name: 'Brush: paint' }).click();
  await pressed('Brush: paint');
  await expect(page.getByRole('group', { name: 'Tool options' })).toContainText(
    'Size',
  );
  await page.keyboard.press('t');
  await pressed('Text: click to place');
  await page.keyboard.press('Escape');
  await pressed('Move and select');
  await expect(page.getByRole('group', { name: 'Tool options' })).toHaveCount(
    0,
  );
});

test('text goes where the photo is clicked, ready to type', async ({
  page,
}) => {
  const { stepsPanel, settingsPanel, canvas } = ui(page);
  await page.keyboard.press('t');
  const { at } = await picture(page);
  const point = at(0.5, 0.75);
  await page.mouse.click(point.x, point.y);
  const text = settingsPanel.getByRole('textbox', {
    name: 'Text',
    exact: true,
  });
  await expect(text).toBeFocused();
  await page.keyboard.type('Hello');
  await expect(stepsPanel.getByRole('listitem')).toHaveText([
    /^TextLayer · 1 item/,
    /^Text“Hello”/,
    /^Background/,
  ]);
  // Back to Move, with the box to drag, centered where it was clicked.
  const box = await canvas
    .getByRole('button', { name: /^Text box/ })
    .boundingBox();
  if (!box) throw new Error('no text box');
  expect(Math.abs(box.x + box.width / 2 - point.x)).toBeLessThan(4);
  expect(Math.abs(box.y + box.height / 2 - point.y)).toBeLessThan(4);
});

test('a dragged rectangle lands where it was drawn', async ({ page }) => {
  const { settingsPanel } = ui(page);
  await page.keyboard.press('u');
  await drag(page, [0.2, 0.3], [0.6, 0.8]);
  const value = (name: string) =>
    settingsPanel.getByRole('spinbutton', { name, exact: true });
  await expect(value('Placement left')).toHaveValue('20');
  await expect(value('Placement top')).toHaveValue('30');
  await expect(value('Placement width')).toHaveValue('40');
  await expect(value('Placement height')).toHaveValue('50');
  expect(near(await pixel(page, 0.4, 0.55), [255, 255, 255])).toBe(true);
  expect(await pixel(page, 0.1, 0.1)).toEqual(PHOTO);
});

test('the brush paints, each stroke an undo, and the eraser takes it away', async ({
  page,
}) => {
  const { stepsPanel } = ui(page);
  const paintRow = stepsPanel
    .getByRole('listitem')
    .filter({ hasText: /^Paint\d/ });
  await page.keyboard.press('b');
  await drag(page, [0.1, 0.5], [0.9, 0.5]);
  await expect(paintRow).toContainText('1 stroke');
  expect(near(await pixel(page, 0.5, 0.5), RED)).toBe(true);

  // With the paint selected, a second stroke goes onto it.
  await stepsPanel.getByRole('button', { name: /^Paint \d/ }).click();
  await drag(page, [0.5, 0.1], [0.5, 0.9]);
  await expect(paintRow).toContainText('2 strokes');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(paintRow).toContainText('1 stroke');

  await page.keyboard.press('e');
  await drag(page, [0.05, 0.5], [0.95, 0.5]);
  // Erasing is a stroke too.
  await expect(paintRow).toContainText('2 strokes');
  expect(near(await pixel(page, 0.5, 0.5), PHOTO)).toBe(true);
});

test('the eraser needs paint to take away', async ({ page }) => {
  await page.keyboard.press('e');
  await drag(page, [0.1, 0.5], [0.9, 0.5]);
  await expect(page.getByText('Nothing to erase here')).toBeVisible();
  await expect(ui(page).stepsPanel.getByRole('listitem')).toHaveText([
    /^Background/,
  ]);
});
