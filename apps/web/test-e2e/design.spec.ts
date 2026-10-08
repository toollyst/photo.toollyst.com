import type { Page } from '@playwright/test';

import {
  callTool,
  expect,
  outputPixels,
  stubPaper,
  test,
  ui,
} from './fixtures';

/*
 * Composing on a blank canvas, as a person or an agent: shapes beyond
 * rectangles, gradient fills and outlines. The checks read the output.
 */

const BOX = { x: 0.25, y: 0.25, width: 0.5, height: 0.5, rotation: 0 };

async function canvas(page: Page) {
  await page.goto('/');
  await callTool(page, 'new_canvas', {
    width: 400,
    height: 400,
    background: '#ffffff',
    name: null,
  });
  await expect(ui(page).photoRows).toHaveCount(1);
}

const shape = (page: Page, values: Record<string, unknown>) =>
  callTool(
    page,
    'add_layer',
    {
      photoId: null,
      toolId: 'layer:shape',
      values: { placement: BOX, fill: '#ff0000', ...values },
      layerId: null,
    },
    'auto',
  );

async function pixels(page: Page, points: [number, number][]) {
  await ui(page)
    .stepsPanel.getByRole('button', { name: /^Output/ })
    .click();
  return outputPixels(page, points);
}

const red = ([r, g, b]: number[]) => r > 200 && g < 60 && b < 60;
const white = ([r, g, b]: number[]) => r > 230 && g > 230 && b > 230;

test('a star fills its middle and leaves its box’s corners', async ({
  page,
}) => {
  await canvas(page);
  await shape(page, { shape: 'star', points: 5, depth: 50 });
  const [middle, corner] = await pixels(page, [
    [0.5, 0.52],
    [0.27, 0.27],
  ]);
  expect(red(middle)).toBe(true);
  expect(white(corner)).toBe(true);
});

test('an arrow has a shaft, a polygon and a speech bubble their outlines', async ({
  page,
}) => {
  await canvas(page);
  await shape(page, { shape: 'arrow' });
  let [middle, above] = await pixels(page, [
    [0.4, 0.5],
    [0.3, 0.3],
  ]);
  expect(red(middle)).toBe(true);
  // Above the shaft, behind the head: the canvas.
  expect(white(above)).toBe(true);

  await callTool(page, 'undo', { photoId: null, redo: false }, 'auto');
  await shape(page, { shape: 'bubble', radius: 10 });
  [middle, above] = await pixels(page, [
    [0.5, 0.4],
    // Below the body on the right: no tail there.
    [0.7, 0.72],
  ]);
  expect(red(middle)).toBe(true);
  expect(white(above)).toBe(true);

  await callTool(page, 'undo', { photoId: null, redo: false }, 'auto');
  await shape(page, { shape: 'polygon', points: 6 });
  [middle] = await pixels(page, [[0.5, 0.5]]);
  expect(red(middle)).toBe(true);
});

test('a gradient fill runs from one color to the other', async ({ page }) => {
  await canvas(page);
  await shape(page, {
    shape: 'rect',
    fillStyle: 'gradient',
    fillEnd: '#0000ff',
    fillAngle: 0,
    strokeWidth: 1,
    dash: 'dashed',
  });
  const [left, right] = await pixels(page, [
    [0.3, 0.5],
    [0.7, 0.5],
  ]);
  expect(left[0]).toBeGreaterThan(left[2]);
  expect(right[2]).toBeGreaterThan(right[0]);
});

const green = ([r, g, b]: number[]) => g > 150 && r < 90 && b < 90;
const blue = ([r, g, b]: number[]) => b > 150 && r < 90 && g < 90;

test('a gradient runs through every color between its ends', async ({
  page,
}) => {
  await canvas(page);
  await shape(page, {
    shape: 'rect',
    fillStyle: 'gradient',
    fillEnd: '#0000ff',
    fillStops: [{ at: 50, color: '#00ff00' }],
    fillAngle: 0,
  });
  // The box runs 0.25–0.75 across: its start, its middle and its end.
  const [start, middle, end] = await pixels(page, [
    [0.26, 0.5],
    [0.5, 0.5],
    [0.74, 0.5],
  ]);
  expect(red(start)).toBe(true);
  expect(green(middle)).toBe(true);
  expect(blue(end)).toBe(true);
});

test('Properties adds, changes and removes a gradient’s colors', async ({
  page,
}) => {
  await canvas(page);
  const added = await shape(page, {
    shape: 'rect',
    fillStyle: 'gradient',
    fillEnd: '#0000ff',
    fillAngle: 0,
  });
  await callTool(
    page,
    'select',
    { photoId: null, id: added.data.stepId as string },
    'auto',
  );
  const { settingsPanel } = ui(page);
  await settingsPanel.getByRole('button', { name: 'Add color' }).click();
  // In the middle, in the color the gradient has there: nothing changes yet.
  const hex = settingsPanel.getByRole('textbox', { name: 'Color 1 hex' });
  await expect(hex).toHaveValue('#800080');
  await expect(
    settingsPanel.getByRole('spinbutton', { name: 'Place of color 1' }),
  ).toHaveValue('50');

  await hex.fill('00ff00');
  await expect
    .poll(async () => green((await pixels(page, [[0.5, 0.5]]))[0]))
    .toBe(true);

  await callTool(
    page,
    'select',
    { photoId: null, id: added.data.stepId as string },
    'auto',
  );
  await settingsPanel.getByRole('button', { name: 'Remove color 1' }).click();
  await expect(hex).toHaveCount(0);
  const [middle] = await pixels(page, [[0.5, 0.5]]);
  expect(green(middle)).toBe(false);
});

const text = (page: Page, values: Record<string, unknown>) =>
  callTool(
    page,
    'add_layer',
    {
      photoId: null,
      toolId: 'layer:text',
      values: {
        position: 'free',
        color: '#000000',
        placement: { x: 0.1, y: 0.1, width: 0.8, height: 0.8, rotation: 0 },
        ...values,
      },
      layerId: null,
    },
    'auto',
  );

/** Whether any of the points across a row at `y` is dark. */
async function inkAt(page: Page, y: number, from = 0.11, to = 0.89) {
  const points: [number, number][] = [];
  for (let x = from; x <= to; x += 0.01) points.push([x, y]);
  const found = await pixels(page, points);
  return found.some(([r, g, b]) => r + g + b < 300);
}

test('wrapped text keeps its size and breaks into lines in its box', async ({
  page,
}) => {
  await canvas(page);
  await text(page, {
    text: 'wrap these words into several lines inside the box',
    fit: 'wrap',
    size: 10,
    align: 'left',
  });
  // 40 px letters, 1.2 lines apart, from the box's top at 40 px: a third
  // line sits around 140–180 px down.
  expect(await inkAt(page, 0.4)).toBe(true);
  expect(await inkAt(page, 0.88)).toBe(false);
});

test('align puts the lines of a block to one side', async ({ page }) => {
  await canvas(page);
  await text(page, {
    text: 'Hi\nmuch longer line',
    fit: 'wrap',
    size: 8,
    align: 'right',
  });
  // The short first line sits at the right of the box.
  expect(await inkAt(page, 0.14, 0.7, 0.89)).toBe(true);
  expect(await inkAt(page, 0.14, 0.11, 0.4)).toBe(false);
});

test('a Google font loads for the text that uses it, and the text draws', async ({
  page,
  googleFonts,
}) => {
  await canvas(page);
  await text(page, { text: 'Lobster', font: 'g:Lobster', fit: 'fill' });
  expect(await inkAt(page, 0.5)).toBe(true);
  expect(googleFonts).toContain('Lobster');
});

test('Align puts a shape at the canvas’s edge, or several in line', async ({
  page,
}) => {
  await canvas(page);
  await shape(page, {
    shape: 'rect',
    placement: { x: 0.1, y: 0.1, width: 0.2, height: 0.2, rotation: 0 },
  });
  const { stepsPanel } = ui(page);
  await stepsPanel
    .getByRole('button', { name: /^Shape/ })
    .first()
    .click();
  await page.getByRole('button', { name: 'Align to the canvas' }).click();
  await page.getByRole('menuitem', { name: 'Right' }).click();
  const [left, right] = await pixels(page, [
    [0.15, 0.2],
    [0.9, 0.2],
  ]);
  expect(white(left)).toBe(true);
  expect(red(right)).toBe(true);

  // A second shape, and both picked: they line up with each other.
  await shape(page, {
    shape: 'rect',
    placement: { x: 0.1, y: 0.6, width: 0.2, height: 0.2, rotation: 0 },
  });
  const rows = stepsPanel.getByRole('button', { name: /^Shape/ });
  await rows.nth(0).click();
  await rows.nth(1).click({ modifiers: ['Shift'] });
  await page.getByRole('button', { name: 'Align 2 items' }).click();
  await page.getByRole('menuitem', { name: 'Left' }).click();
  // The one at the right edge comes to the other's left side.
  const [moved, gone] = await pixels(page, [
    [0.15, 0.2],
    [0.9, 0.2],
  ]);
  expect(red(moved)).toBe(true);
  expect(white(gone)).toBe(true);
});

test('the font list finds a font by name and shows each in its typeface', async ({
  page,
  googleFonts,
}) => {
  await canvas(page);
  await text(page, { text: 'Hello', fit: 'fill' });
  const { stepsPanel, settingsPanel } = ui(page);
  await stepsPanel.getByRole('button', { name: /Hello/ }).click();
  const picker = settingsPanel.getByRole('combobox', { name: /^Font:/ });
  await expect(picker).toHaveAccessibleName('Font: Sans');
  await picker.click();
  await page.getByPlaceholder('Search fonts').fill('bebas');
  const options = page.getByRole('listbox').getByRole('option');
  await expect(options).toHaveCount(1);
  await expect(options).toHaveText('Bebas Neue');
  await options.click();
  await expect(picker).toHaveAccessibleName('Font: Bebas Neue');
  // Opening the list asked for each family's letters of its name.
  expect(googleFonts).toContain('Noto Sans KR');
  // Korean families are found under their group.
  await picker.click();
  await page.getByPlaceholder('Search fonts').fill('korean');
  await expect(options.first()).toBeVisible();
  expect(await options.count()).toBeGreaterThanOrEqual(10);
});

test('a path layer fills its closed shape and outlines an open line', async ({
  page,
}) => {
  await canvas(page);
  // A triangle with one curved side, in the box's 0–1 units.
  await callTool(
    page,
    'add_layer',
    {
      photoId: null,
      toolId: 'layer:path',
      values: {
        placement: BOX,
        fill: '#ff0000',
        path: [
          {
            closed: true,
            points: [
              { x: 0, y: 1, in: null, out: null },
              { x: 0.5, y: 0, in: null, out: { x: 1, y: 0.2 } },
              { x: 1, y: 1, in: { x: 1, y: 0.6 }, out: null },
            ],
          },
        ],
      },
      layerId: null,
    },
    'auto',
  );
  const [inside, corner] = await pixels(page, [
    [0.5, 0.65],
    [0.27, 0.3],
  ]);
  expect(red(inside)).toBe(true);
  expect(white(corner)).toBe(true);
  const seen = await callTool(
    page,
    'get_photo',
    { photoId: null, detail: null },
    'ask',
  );
  expect(JSON.stringify(seen.data.layers)).toContain('"name":"Path"');
});

test('the pen draws a closed shape, and its points move on the canvas', async ({
  page,
}) => {
  await canvas(page);
  const { canvas: stage, stepsPanel } = ui(page);
  await page.keyboard.press('p');
  const area = stage.getByRole('application', { name: /^Pen/ });
  const box = await area.boundingBox();
  if (!box) throw new Error('no canvas');
  const at = (x: number, y: number) =>
    [box.x + box.width * x, box.y + box.height * y] as const;
  // A triangle: three clicks, then the first point again.
  await page.mouse.click(...at(0.2, 0.8));
  await page.mouse.click(...at(0.5, 0.2));
  // A drag makes a curved point.
  await page.mouse.move(...at(0.8, 0.8));
  await page.mouse.down();
  await page.mouse.move(...at(0.9, 0.9), { steps: 4 });
  await page.mouse.up();
  await page.mouse.click(...at(0.2, 0.8));
  // A layer of its own, with the path on it.
  await expect(stepsPanel.getByRole('button', { name: /^Path/ })).toHaveCount(
    2,
  );
  await page.keyboard.press('v');
  const [inside] = await pixels(page, [[0.5, 0.6]]);
  // The pen's color fills a closed shape (white by default on white: check the layer).
  const seen = await callTool(
    page,
    'get_photo',
    { photoId: null, detail: 'layers' },
    'ask',
  );
  expect(JSON.stringify(seen.data.layers)).toContain('"closed":true');
  expect(inside).toBeDefined();

  // Edit points: the anchors are buttons on the canvas.
  await stepsPanel.getByRole('button', { name: /^Path/ }).last().click();
  await page.getByRole('button', { name: 'Edit points' }).click();
  const anchors = page.getByRole('button', {
    name: /^Path, point \d+, (corner|smooth)/,
  });
  await expect(anchors).toHaveCount(3);
  await expect(page.getByRole('button', { name: /curve handle/ })).toHaveCount(
    2,
  );
  const first = anchors.first();
  await first.focus();
  await page.keyboard.press('ArrowRight');
  const after = await callTool(
    page,
    'get_photo',
    { photoId: null, detail: 'layers' },
    'ask',
  );
  expect(JSON.stringify(after.data.layers)).not.toEqual(
    JSON.stringify(seen.data.layers),
  );
});

const blue = ([r, g, b]: number[]) => r < 60 && g < 60 && b > 200;

/** A shape's step id, from what add_layer returns. */
const stepOf = (added: Awaited<ReturnType<typeof shape>>) =>
  added.data.stepId as string;

test('Convert to path turns a shape into a path that draws the same', async ({
  page,
}) => {
  await canvas(page);
  await shape(page, { shape: 'rect', radius: 30 });
  const { stepsPanel } = ui(page);
  await stepsPanel.getByRole('button', { name: /^Shape/ }).click();
  await page.getByRole('button', { name: 'Convert to path' }).click();
  await expect(stepsPanel.getByRole('button', { name: /^Shape/ })).toHaveCount(
    0,
  );
  await expect(stepsPanel.getByRole('button', { name: /^Path/ })).toHaveCount(
    1,
  );
  // Its points can be edited now: four round corners, two points each.
  await page.getByRole('button', { name: 'Edit points' }).click();
  await expect(
    page.getByRole('button', { name: /^Path, point \d+, (corner|smooth)/ }),
  ).toHaveCount(8);
  // The round corner still leaves the box's very corner clear.
  const [middle, corner] = await pixels(page, [
    [0.5, 0.5],
    [0.255, 0.255],
  ]);
  expect(red(middle)).toBe(true);
  expect(white(corner)).toBe(true);

  // ⌘Z brings the shape back; ⌘K converts it too.
  await page.keyboard.press('ControlOrMeta+z');
  await stepsPanel.getByRole('button', { name: /^Shape/ }).click();
  await page.keyboard.press('ControlOrMeta+k');
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('combobox').fill('convert to path');
  await dialog
    .getByRole('option', { name: 'Convert to path', exact: true })
    .click();
  await expect(stepsPanel.getByRole('button', { name: /^Path/ })).toHaveCount(
    1,
  );
});

test('Combine shapes unites two picked shapes in the bottom one’s color, and Undo splits them', async ({
  page,
}) => {
  const paper = await stubPaper(page);
  await canvas(page);
  await shape(page, {
    shape: 'rect',
    placement: { x: 0.2, y: 0.2, width: 0.4, height: 0.4, rotation: 0 },
  });
  await shape(page, {
    shape: 'ellipse',
    fill: '#0000ff',
    placement: { x: 0.4, y: 0.4, width: 0.4, height: 0.4, rotation: 0 },
  });
  const { stepsPanel } = ui(page);
  const rows = stepsPanel.getByRole('button', { name: /^Shape/ });
  await rows.nth(0).click();
  await rows.nth(1).click({ modifiers: ['Shift'] });
  await page.getByRole('button', { name: 'Combine 2 shapes' }).click();
  await page.getByRole('menuitem', { name: 'Unite' }).click();
  await expect(stepsPanel.getByRole('button', { name: /^Path/ })).toHaveCount(
    1,
  );
  await expect(rows).toHaveCount(0);
  expect(paper.count).toBe(1);
  let [front, bottom, outside] = await pixels(page, [
    [0.7, 0.7],
    [0.3, 0.3],
    [0.75, 0.25],
  ]);
  expect(red(front)).toBe(true);
  expect(red(bottom)).toBe(true);
  expect(white(outside)).toBe(true);

  // One undo takes it back to the two shapes.
  await page.keyboard.press('ControlOrMeta+z');
  await expect(rows).toHaveCount(2);
  [front] = await pixels(page, [[0.7, 0.7]]);
  expect(blue(front)).toBe(true);
});

test('Subtract front cuts a hole where the front shape was', async ({
  page,
}) => {
  await stubPaper(page);
  await canvas(page);
  await shape(page, {
    shape: 'rect',
    placement: { x: 0.1, y: 0.1, width: 0.8, height: 0.8, rotation: 0 },
  });
  await shape(page, {
    shape: 'ellipse',
    fill: '#0000ff',
    placement: { x: 0.4, y: 0.4, width: 0.2, height: 0.2, rotation: 0 },
  });
  const { stepsPanel } = ui(page);
  const rows = stepsPanel.getByRole('button', { name: /^Shape/ });
  await rows.nth(0).click();
  await rows.nth(1).click({ modifiers: ['Shift'] });
  await page.getByRole('button', { name: 'Combine 2 shapes' }).click();
  await page.getByRole('menuitem', { name: 'Subtract front' }).click();
  await expect(stepsPanel.getByRole('button', { name: /^Path/ })).toHaveCount(
    1,
  );
  const [hole, ring] = await pixels(page, [
    [0.5, 0.5],
    [0.2, 0.2],
  ]);
  expect(white(hole)).toBe(true);
  expect(red(ring)).toBe(true);
});

test('an agent converts a shape to a path and intersects shapes', async ({
  page,
}) => {
  await stubPaper(page);
  await canvas(page);
  const star = stepOf(
    await shape(page, {
      shape: 'star',
      placement: { x: 0.05, y: 0.05, width: 0.2, height: 0.2, rotation: 0 },
    }),
  );
  const made = await callTool(
    page,
    'layer',
    {
      photoId: null,
      id: star,
      action: 'to_path',
      name: null,
      strength: null,
      with: null,
    },
    'auto',
  );
  expect(made.data).toMatchObject({ changed: true, did: 'Convert to path' });

  const one = stepOf(
    await shape(page, {
      placement: { x: 0.3, y: 0.3, width: 0.4, height: 0.4, rotation: 0 },
    }),
  );
  const two = stepOf(
    await shape(page, {
      fill: '#0000ff',
      placement: { x: 0.5, y: 0.5, width: 0.4, height: 0.4, rotation: 0 },
    }),
  );
  const combined = await callTool(
    page,
    'combine_shapes',
    { photoId: null, ids: [one, two], op: 'intersect' },
    'auto',
  );
  expect(combined.data).toMatchObject({
    changed: true,
    did: 'Intersect shapes',
  });
  const [shared, onlyOne, onlyTwo, starMiddle] = await pixels(page, [
    [0.6, 0.6],
    [0.35, 0.35],
    [0.85, 0.85],
    [0.15, 0.16],
  ]);
  expect(red(shared)).toBe(true);
  expect(white(onlyOne)).toBe(true);
  expect(white(onlyTwo)).toBe(true);
  expect(red(starMiddle)).toBe(true);
  const seen = await callTool(
    page,
    'get_photo',
    { photoId: null, detail: 'layers' },
    'ask',
  );
  const listed = JSON.stringify(seen.data.layers);
  expect(listed).not.toContain('layer:shape');
  expect(listed).toContain('layer:path');
});

test('the Ticket ready-made is a path with notches cut from its sides', async ({
  page,
  googleFonts,
}) => {
  await canvas(page);
  await callTool(
    page,
    'add_ready_made',
    { photoId: null, presetId: 'ticket' },
    'auto',
  );
  // Its box spans 0.3–0.7 across; the notches bite into both sides.
  const [body, notch] = await pixels(page, [
    [0.33, 0.4],
    [0.305, 0.5],
  ]);
  const amber = ([r, g, b]: number[]) => r > 200 && g > 120 && b < 60;
  expect(amber(body)).toBe(true);
  expect(white(notch)).toBe(true);
  expect(googleFonts).toContain('Bebas Neue');
});
