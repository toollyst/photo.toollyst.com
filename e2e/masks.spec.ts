import type { Page } from '@playwright/test';

import {
  expect,
  openWithPicker,
  outputPixels,
  solidPhoto,
  test,
  ui,
} from './fixtures';

const PHOTO: [number, number, number] = [220, 120, 60];
const FILL: [number, number, number] = [29, 78, 216];

async function addLayer(page: Page, ...path: string[]) {
  await ui(page).stepsPanel.getByRole('button', { name: 'Add layer' }).click();
  for (const name of path) {
    await page.getByRole('menuitem', { name, exact: true }).click();
  }
  await expect(page.getByRole('menu')).toHaveCount(0);
}

const section = (page: Page, name: string) =>
  ui(page).settingsPanel.getByRole('region', { name, exact: true });

async function setNumber(page: Page, name: string, value: number) {
  const input = ui(page).settingsPanel.getByRole('spinbutton', {
    name,
    exact: true,
  });
  await input.fill(String(value));
  await input.press('Tab');
}

const near = (actual: number[], expected: readonly number[], tolerance = 3) =>
  actual.every((value, i) => Math.abs(value - expected[i]) <= tolerance);

async function output(page: Page, points: [number, number][]) {
  await ui(page)
    .stepsPanel.getByRole('button', { name: /^Output/ })
    .click();
  return outputPixels(page, points);
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await openWithPicker(page, [solidPhoto('photo.png', 320, 200, PHOTO)]);
});

test('a rectangle mask shows a layer only inside its frame, or outside when inverted', async ({
  page,
}) => {
  const { stepsPanel, settingsPanel } = ui(page);
  await addLayer(page, 'Fill', 'Color');
  const mask = section(page, 'Mask');
  await mask.getByRole('combobox', { name: 'Mask' }).selectOption('Rectangle');
  await setNumber(page, 'Mask soft edge', 0);
  await expect(
    stepsPanel.getByRole('button', {
      name: /^Color fill #1d4ed8 · rectangle mask/,
    }),
  ).toBeVisible();
  // The frame starts in the middle half of the photo.
  await expect(
    mask.getByRole('spinbutton', { name: 'Mask frame left' }),
  ).toHaveValue('25');

  const inside: [number, number] = [0.5, 0.5];
  const outside: [number, number] = [0.1, 0.1];
  let [a, b] = await output(page, [inside, outside]);
  expect(near(a, FILL)).toBe(true);
  expect(near(b, PHOTO)).toBe(true);

  await stepsPanel.getByRole('button', { name: /^Color fill/ }).click();
  await settingsPanel.getByRole('switch', { name: 'Invert mask' }).click();
  [a, b] = await output(page, [inside, outside]);
  expect(near(a, PHOTO)).toBe(true);
  expect(near(b, FILL)).toBe(true);
});

test('a mask and opacity together: half strength inside, untouched outside', async ({
  page,
}) => {
  const { settingsPanel } = ui(page);
  await addLayer(page, 'Fill', 'Color');
  await settingsPanel
    .getByRole('combobox', { name: 'Mask' })
    .selectOption('Ellipse');
  await setNumber(page, 'Mask soft edge', 0);
  await setNumber(page, 'Opacity', 50);
  const [inside, outside] = await output(page, [
    [0.5, 0.5],
    [0.02, 0.02],
  ]);
  const half = PHOTO.map((value, i) => (value + FILL[i]) / 2);
  expect(near(inside, half)).toBe(true);
  expect(near(outside, PHOTO)).toBe(true);
});

test('a linear gradient mask fades a layer out between its two points', async ({
  page,
}) => {
  const { stepsPanel, settingsPanel } = ui(page);
  await addLayer(page, 'Fill', 'Color');
  await settingsPanel
    .getByRole('combobox', { name: 'Mask' })
    .selectOption('Linear gradient');
  // Points, not a soft edge: a gradient is soft already.
  await expect(
    settingsPanel.getByRole('spinbutton', { name: 'Mask soft edge' }),
  ).toHaveCount(0);
  await expect(
    settingsPanel.getByRole('spinbutton', { name: 'Gradient start top' }),
  ).toHaveValue('0');
  await expect(
    settingsPanel.getByRole('spinbutton', { name: 'Gradient end top' }),
  ).toHaveValue('50');

  const [top, middle, bottom] = await output(page, [
    [0.5, 0.01],
    [0.5, 0.25],
    [0.5, 0.8],
  ]);
  expect(near(top, FILL, 8)).toBe(true);
  expect(near(bottom, PHOTO)).toBe(true);
  // Halfway between the points, about half of each.
  middle.forEach((value, i) => {
    expect(Math.abs(value - (PHOTO[i] + FILL[i]) / 2)).toBeLessThan(20);
  });

  // Swap the ends: now the bottom of the gradient is full.
  await stepsPanel.getByRole('button', { name: /^Color fill/ }).click();
  await setNumber(page, 'Gradient start top', 100);
  await setNumber(page, 'Gradient end top', 50);
  const [newTop, newBottom] = await output(page, [
    [0.5, 0.2],
    [0.5, 0.99],
  ]);
  expect(near(newTop, PHOTO)).toBe(true);
  expect(near(newBottom, FILL, 8)).toBe(true);
});

test('a layer with its own area keeps it, and gets no mask', async ({
  page,
}) => {
  await addLayer(page, 'Effect', 'Blur');
  await expect(section(page, 'Area')).toBeVisible();
  await expect(section(page, 'Mask')).toHaveCount(0);
});
