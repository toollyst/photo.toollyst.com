import type { Page } from '@playwright/test';

import { callTool, expect, outputPixels, test, ui } from './fixtures';

/*
 * Layer styles (Photoshop's layer effects) on a layer: a stroke and a drop
 * shadow drawn from what is on it, set by an agent and shown in the
 * layer's Properties under Style. The checks read the output.
 */

/** A blue square in the middle of a white 400 × 400 canvas, on a layer of its own. */
async function square(page: Page): Promise<string> {
  await page.goto('/');
  await callTool(page, 'new_canvas', {
    width: 400,
    height: 400,
    background: '#ffffff',
    name: null,
    pages: null,
    gap: null,
  });
  await expect(ui(page).photoRows).toHaveCount(1);
  const added = await callTool(
    page,
    'add_layer',
    {
      photoId: null,
      toolId: 'layer:shape',
      values: {
        placement: { x: 0.35, y: 0.35, width: 0.3, height: 0.3, rotation: 0 },
        fill: '#0000ff',
      },
      layerId: null,
    },
    'auto',
  );
  return added.data.layerId as string;
}

const style = (page: Page, layerId: string, values: Record<string, unknown>) =>
  callTool(
    page,
    'set_values',
    { photoId: null, stepId: layerId, values, props: null },
    'auto',
  );

async function pixels(page: Page, points: [number, number][]) {
  await ui(page)
    .stepsPanel.getByRole('button', { name: /^Output/ })
    .click();
  return outputPixels(page, points);
}

const red = ([r, g, b]: number[]) => r > 200 && g < 60 && b < 60;
const blue = ([r, g, b]: number[]) => r < 60 && g < 60 && b > 200;
const black = ([r, g, b]: number[]) => r < 40 && g < 40 && b < 40;
const white = ([r, g, b]: number[]) => r > 230 && g > 230 && b > 230;

// The square spans 140–260 px. Just left of it, and 20 px below it.
const POINTS: [number, number][] = [
  [0.5, 0.5],
  [0.34, 0.5],
  [0.5, 0.7],
  [0.1, 0.1],
];

test('a stroke and a drop shadow are drawn from what is on the layer', async ({
  page,
}) => {
  const layerId = await square(page);
  let [middle, left, below, corner] = await pixels(page, POINTS);
  expect(blue(middle)).toBe(true);
  expect(white(left)).toBe(true);
  expect(white(below)).toBe(true);

  const done = await style(page, layerId, {
    // 2 % of 400 px: an 8 px outline outside the square.
    styleStroke: true,
    styleStrokeColor: '#ff0000',
    styleStrokeWidth: 2,
    // Light from straight above: a hard shadow 40 px down.
    styleShadow: true,
    styleShadowOpacity: 100,
    styleShadowAngle: 90,
    styleShadowDistance: 10,
    styleShadowSize: 0,
  });
  expect(done.isError).toBeFalsy();
  [middle, left, below, corner] = await pixels(page, POINTS);
  // The square stays on top of its style.
  expect(blue(middle)).toBe(true);
  expect(red(left)).toBe(true);
  expect(black(below)).toBe(true);
  expect(white(corner)).toBe(true);

  // Switched off, the layer is as it was.
  await style(page, layerId, { styleStroke: false, styleShadow: false });
  [middle, left, below] = await pixels(page, POINTS);
  expect(blue(middle)).toBe(true);
  expect(white(left)).toBe(true);
  expect(white(below)).toBe(true);
});

test('a layer’s Properties show its style, each effect’s settings while it is on', async ({
  page,
}) => {
  const layerId = await square(page);
  await style(page, layerId, { styleShadow: true });
  const { stepsPanel, settingsPanel } = ui(page);
  await stepsPanel.getByRole('button', { name: /Layer · 1 item/ }).click();
  const section = settingsPanel.getByRole('region', { name: 'Style' });
  await expect(
    section.getByRole('switch', { name: 'Drop shadow' }),
  ).toBeChecked();
  await expect(
    section.getByText('Shadow distance', { exact: true }),
  ).toBeVisible();
  await expect(
    section.getByText('Outer glow color', { exact: true }),
  ).toHaveCount(0);
  await section.getByRole('switch', { name: 'Outer glow' }).click();
  await expect(
    section.getByText('Outer glow color', { exact: true }),
  ).toBeVisible();
  // One undo takes the switch back.
  await page.keyboard.press('ControlOrMeta+z');
  await expect(
    section.getByText('Outer glow color', { exact: true }),
  ).toHaveCount(0);
});
