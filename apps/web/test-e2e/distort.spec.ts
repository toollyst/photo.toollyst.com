import type { Page } from '@playwright/test';

import { callTool, expect, outputPixels, test, ui } from './fixtures';

/*
 * Mirror, slant, perspective, warp and liquify (F3b). No screen offers them
 * yet besides ⌘-dragging a picture's corner, so an agent does them, through
 * the same edits a screen will call, and the pixels are checked.
 */

const RED = [255, 0, 0];
const WHITE = [255, 255, 255];

/** Near a color, as encoding and soft edges leave it. */
const near = (pixel: number[], color: number[]) =>
  pixel.every((value, i) => Math.abs(value - color[i]) < 40);

/** A red picture to place, then the white canvas being edited. */
async function canvases(page: Page) {
  await page.goto('/');
  const red = (
    await callTool(page, 'new_canvas', {
      width: 200,
      height: 200,
      background: '#ff0000',
      name: 'red',
      pages: null,
      gap: null,
    })
  ).data.photoId as string;
  const white = (
    await callTool(page, 'new_canvas', {
      width: 400,
      height: 300,
      background: '#ffffff',
      name: 'white',
      pages: null,
      gap: null,
    })
  ).data.photoId as string;
  await expect(ui(page).photoRows).toHaveCount(2);
  return { red, white };
}

const addLayer = async (
  page: Page,
  toolId: string,
  values: Record<string, unknown>,
) =>
  (
    await callTool(
      page,
      'add_layer',
      { photoId: null, toolId, values, layerId: null },
      'auto',
    )
  ).data.stepId as string;

const reshape = (page: Page, args: Record<string, unknown>) =>
  callTool(
    page,
    'reshape',
    {
      photoId: null,
      flip: null,
      skew: null,
      corners: null,
      warp: null,
      ...args,
    },
    'auto',
  );

/** The output's colors at `points`, with the output shown on the canvas. */
async function outputAt(page: Page, points: [number, number][]) {
  await ui(page)
    .stepsPanel.getByRole('button', { name: /^Output/ })
    .click();
  return outputPixels(page, points);
}

const rect = (x: number, y: number, width: number, height: number) => ({
  x,
  y,
  width,
  height,
  rotation: 0,
});

test.describe('flip and skew', () => {
  test('mirrors items as one, about the box around them', async ({ page }) => {
    await canvases(page);
    const red = await addLayer(page, 'layer:shape', {
      shape: 'rect',
      fill: '#ff0000',
      placement: rect(0.1, 0.4, 0.2, 0.2),
    });
    const blue = await addLayer(page, 'layer:shape', {
      shape: 'rect',
      fill: '#0000ff',
      placement: rect(0.6, 0.4, 0.2, 0.2),
    });
    const flipped = await reshape(page, {
      ids: [red, blue],
      flip: 'horizontal',
    });
    expect(flipped.data).toMatchObject({ changed: true });
    const [left, right] = await outputAt(page, [
      [0.2, 0.5],
      [0.7, 0.5],
    ]);
    expect(near(left, [0, 0, 255])).toBe(true);
    expect(near(right, RED)).toBe(true);
  });

  test('slants a shape about its middle', async ({ page }) => {
    await canvases(page);
    const bar = await addLayer(page, 'layer:shape', {
      shape: 'rect',
      fill: '#ff0000',
      placement: rect(0.4, 0.2, 0.2, 0.6),
    });
    await reshape(page, { ids: [bar], skew: [45, 0] });
    // 45° across: the top leans left and the bottom right, by the height.
    const [top, topMiddle, bottom, bottomMiddle] = await outputAt(page, [
      [0.3, 0.25],
      [0.5, 0.25],
      [0.7, 0.75],
      [0.5, 0.75],
    ]);
    expect(near(top, RED)).toBe(true);
    expect(near(topMiddle, WHITE)).toBe(true);
    expect(near(bottom, RED)).toBe(true);
    expect(near(bottomMiddle, WHITE)).toBe(true);
  });
});

test.describe('perspective and warp', () => {
  test('draws a picture into four corners', async ({ page }) => {
    const { red } = await canvases(page);
    const image = await addLayer(page, 'layer:image', {
      photos: [red],
      placement: rect(0.25, 0.25, 0.5, 0.5),
    });
    const bent = await reshape(page, {
      ids: [image],
      corners: [0.45, 0.1, 0.55, 0.1, 0.9, 0.9, 0.1, 0.9],
    });
    expect(bent.data).toMatchObject({ changed: true, did: 'Distort' });
    // A trapezoid: narrow at the top, wide at the bottom.
    const [topSide, topMiddle, bottomSide, outside] = await outputAt(page, [
      [0.3, 0.15],
      [0.5, 0.15],
      [0.2, 0.85],
      [0.05, 0.5],
    ]);
    expect(near(topSide, WHITE)).toBe(true);
    expect(near(topMiddle, RED)).toBe(true);
    expect(near(bottomSide, RED)).toBe(true);
    expect(near(outside, WHITE)).toBe(true);
    const off = await reshape(page, { ids: [image], corners: [] });
    expect(off.data).toMatchObject({ did: 'Remove perspective' });
  });

  test('bends a picture with a ready-made warp', async ({ page }) => {
    const { red } = await canvases(page);
    const image = await addLayer(page, 'layer:image', {
      photos: [red],
      fit: 'stretch',
      placement: rect(0.25, 0.4, 0.5, 0.3),
    });
    await reshape(page, {
      ids: [image],
      warp: { style: 'arc', bend: 100, mesh: null },
    });
    // The arc lifts the middle above where the top edge was; the corners stay.
    const [lifted, corner] = await outputAt(page, [
      [0.5, 0.33],
      [0.27, 0.33],
    ]);
    expect(near(lifted, RED)).toBe(true);
    expect(near(corner, WHITE)).toBe(true);
  });

  test('⌘-dragging a corner of a picture puts it in perspective', async ({
    page,
  }) => {
    const { red } = await canvases(page);
    await addLayer(page, 'layer:image', {
      photos: [red],
      placement: rect(0.25, 0.25, 0.5, 0.5),
    });
    const { canvas } = ui(page);
    const box = canvas.getByRole('button', { name: /box\./ });
    await expect(box).toBeVisible();
    const bounds = await box.boundingBox();
    if (!bounds) throw new Error('No box');
    const corner = {
      x: bounds.x + bounds.width,
      y: bounds.y + bounds.height,
    };
    await page.keyboard.down('ControlOrMeta');
    await page.mouse.move(corner.x, corner.y);
    await page.mouse.down();
    // Out by four tenths of the box each way.
    await page.mouse.move(
      corner.x + bounds.width * 0.4,
      corner.y + bounds.height * 0.4,
      { steps: 5 },
    );
    await page.mouse.up();
    await page.keyboard.up('ControlOrMeta');
    const read = JSON.stringify(
      (await callTool(page, 'get_photo', { photoId: null, detail: 'layers' }))
        .data.layers,
    );
    expect(read).toContain('"corners"');
    // The bent picture's corners show, to drag on.
    await expect(canvas.getByTestId('perspective-corner')).toHaveCount(4);
    // The far corner reached past where the box was.
    const [past] = await outputAt(page, [[0.78, 0.82]]);
    expect(near(past, RED)).toBe(true);
  });
});

test('liquify pushes the picture along a stroke', async ({ page }) => {
  await canvases(page);
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff0000',
    placement: rect(0.45, 0.1, 0.1, 0.8),
  });
  const before = await outputAt(page, [[0.65, 0.5]]);
  expect(near(before[0], WHITE)).toBe(true);
  const made = await callTool(
    page,
    'liquify',
    {
      photoId: null,
      stepId: null,
      strokes: [
        {
          mode: 'push',
          size: 30,
          strength: 100,
          points: [0.5, 0.5, 0.6, 0.5, 0.7, 0.5],
        },
      ],
    },
    'auto',
  );
  expect(made.data).toMatchObject({ changed: true });
  const [pushed, above] = await outputAt(page, [
    [0.65, 0.5],
    [0.65, 0.15],
  ]);
  expect(near(pushed, RED)).toBe(true);
  // Outside the brush nothing moved.
  expect(near(above, WHITE)).toBe(true);
});
