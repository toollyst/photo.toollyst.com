import type { Page } from '@playwright/test';

import { callTool, expect, test, ui } from './fixtures';

/*
 * Several items as one, as in Illustrator: picked with a box dragged on
 * empty canvas or ⇧-click, they get one box that moves, scales and turns
 * them all, in one undo. A selected layer moves with everything on it.
 */

type Box = { x: number; y: number; width: number; height: number };

const at = (x: number, y: number) => ({
  x,
  y,
  width: 0.2,
  height: 0.2,
  rotation: 0,
});

async function blank(page: Page) {
  await page.goto('/');
  await callTool(page, 'new_canvas', {
    width: 1000,
    height: 800,
    background: '#ffffff',
    name: null,
    pages: null,
    gap: null,
  });
  await expect(ui(page).photoRows).toHaveCount(1);
}

/** A rectangle, on its own layer or on `layerId`; the layer's id. */
async function shape(
  page: Page,
  placement: ReturnType<typeof at>,
  layerId: string | null = null,
) {
  const { data } = await callTool(
    page,
    'add_layer',
    {
      photoId: null,
      toolId: 'layer:shape',
      values: { placement, fill: '#ff0000' },
      layerId,
    },
    'auto',
  );
  return data.layerId as string;
}

/** Every shape's stored box, left to right. */
async function boxes(page: Page): Promise<Box[]> {
  const photo = (
    await callTool(page, 'get_photo', { photoId: null, detail: 'layers' })
  ).data;
  return [
    ...JSON.stringify(photo).matchAll(
      /"placement":\{"x":(-?[\d.e-]+),"y":(-?[\d.e-]+),"width":([\d.e-]+),"height":([\d.e-]+)/g,
    ),
  ]
    .map(([, x, y, width, height]) => ({
      x: Number(x),
      y: Number(y),
      width: Number(width),
      height: Number(height),
    }))
    .sort((a, b) => a.x - b.x);
}

const round = (n: number) => Math.round(n * 1000) / 1000;

async function showOutput(page: Page) {
  await ui(page)
    .stepsPanel.getByRole('button', { name: /^Output/ })
    .click();
}

/** Drags from one point to another of the canvas picker, in 0–1 units of the picture. */
async function dragOnPicture(
  page: Page,
  from: [number, number],
  to: [number, number],
) {
  const area = await page.getByTestId('canvas-picker').boundingBox();
  if (!area) throw new Error('nothing to pick');
  await page.mouse.move(
    area.x + area.width * from[0],
    area.y + area.height * from[1],
  );
  await page.mouse.down();
  await page.mouse.move(
    area.x + area.width * to[0],
    area.y + area.height * to[1],
    { steps: 6 },
  );
  await page.mouse.up();
  return area;
}

test('a box dragged on empty canvas picks what it touches; dragging one moves all, in one undo', async ({
  page,
}) => {
  await blank(page);
  await shape(page, at(0.1, 0.1));
  await shape(page, at(0.6, 0.5));
  await showOutput(page);

  // Only the first is inside the box: picked alone, it is selected.
  await dragOnPicture(page, [0.02, 0.02], [0.35, 0.35]);
  await expect(
    ui(page).canvas.getByRole('button', { name: /^Shape box/ }),
  ).toBeVisible();
  await showOutput(page);

  // Both touched: picked together, one box around them.
  await dragOnPicture(page, [0.02, 0.02], [0.7, 0.6]);
  await expect(page.getByTestId('picked-outline')).toHaveCount(2);
  await expect(page.getByTestId('group-box')).toBeVisible();

  const before = await boxes(page);
  const area = await dragOnPicture(page, [0.2, 0.2], [0.3, 0.25]);
  expect(area.width).toBeGreaterThan(0);
  await expect
    .poll(async () => (await boxes(page)).map((box) => round(box.x)))
    .toEqual([0.2, 0.7]);
  const after = await boxes(page);
  expect(round(after[0].y - before[0].y)).toBe(0.05);
  expect(round(after[1].y - before[1].y)).toBe(0.05);
  // Sizes are kept.
  expect(after.map((box) => round(box.width))).toEqual([0.2, 0.2]);

  await page.keyboard.press('ControlOrMeta+z');
  await expect
    .poll(async () => (await boxes(page)).map((box) => round(box.x)))
    .toEqual([0.1, 0.6]);
});

test('the box’s corner scales them all about it; arrow keys nudge them all', async ({
  page,
}) => {
  await blank(page);
  await shape(page, at(0.1, 0.1));
  await shape(page, at(0.5, 0.3));
  await showOutput(page);
  // ⇧-click picks them one by one.
  const area = await page.getByTestId('canvas-picker').boundingBox();
  if (!area) throw new Error('nothing to pick');
  await page.keyboard.down('Shift');
  await page.mouse.click(area.x + area.width * 0.2, area.y + area.height * 0.2);
  await page.mouse.click(area.x + area.width * 0.6, area.y + area.height * 0.4);
  await page.keyboard.up('Shift');
  await expect(page.getByTestId('group-box')).toBeVisible();

  // The box spans 0.1–0.7 across and 0.1–0.5 down: pull its right bottom
  // corner half as far again.
  const corner = await page.getByTestId('group-se').boundingBox();
  if (!corner) throw new Error('no corner');
  const from = {
    x: corner.x + corner.width / 2,
    y: corner.y + corner.height / 2,
  };
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + area.width * 0.3, from.y + area.height * 0.2, {
    steps: 6,
  });
  await page.mouse.up();
  // 1.5 times: positions from the box's left top and sizes alike.
  await expect
    .poll(async () => (await boxes(page)).map((box) => round(box.width)))
    .toEqual([0.3, 0.3]);
  const scaled = await boxes(page);
  expect(scaled.map((box) => round(box.x))).toEqual([0.1, 0.7]);

  await page.evaluate(() =>
    (document.activeElement as HTMLElement | null)?.blur(),
  );
  await page.keyboard.press('Shift+ArrowRight');
  await expect
    .poll(async () => (await boxes(page)).map((box) => round(box.x)))
    .toEqual([0.11, 0.71]);
});

test('with a layer selected, dragging anything on it moves the whole layer', async ({
  page,
}) => {
  await blank(page);
  const layer = await shape(page, at(0.1, 0.1));
  await shape(page, at(0.5, 0.5), layer);
  await callTool(page, 'select', { photoId: null, id: layer }, 'auto');
  await expect(page.getByTestId('group-box')).toBeVisible();
  await dragOnPicture(page, [0.6, 0.6], [0.7, 0.6]);
  await expect
    .poll(async () => (await boxes(page)).map((box) => round(box.x)))
    .toEqual([0.2, 0.6]);
});

test('an agent moves and scales several together', async ({ page }) => {
  await blank(page);
  const a = await shape(page, at(0.1, 0.1));
  const b = await shape(page, at(0.5, 0.1));
  const moved = await callTool(
    page,
    'transform',
    {
      photoId: null,
      ids: [a, b],
      to: null,
      by: [0, 0.2],
      scale: 0.5,
      rotate: null,
    },
    'auto',
  );
  expect(moved.data).toMatchObject({ changed: true });
  // The box around them (0.1–0.7) halves about its middle, then moves down.
  const after = await boxes(page);
  expect(after.map((box) => round(box.x))).toEqual([0.25, 0.45]);
  expect(after.map((box) => round(box.y))).toEqual([0.35, 0.35]);
  expect(after.map((box) => round(box.width))).toEqual([0.1, 0.1]);
});
