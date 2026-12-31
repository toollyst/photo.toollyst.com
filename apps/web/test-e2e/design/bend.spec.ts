import type { Page } from '@playwright/test';
import { addLayer, box, call, openImage } from '../engine/agent';
import { expect, pixelPng, settle, test, ui } from '../fixtures';
import { undos } from '../masks/mask';
import { BANDS, openBands } from '../retouch/reshape';
import { retouched, setLine } from '../retouch/retouch';
import { onScreen, type XY } from '../selection/area-draw';

/*
 * A picture laid on the photo bent by hand (docs/build/items/S-31.md): the
 * ready-made warps, the points of a mesh and what is between them, and its
 * four corners.
 */

type Placed = {
  x: number;
  y: number;
  width: number;
  height: number;
  corners?: number[];
  warp?: {
    columns: number;
    rows: number;
    points: number[];
    made?: { style: string; bend: number };
  };
};

/** The photo with a picture of it laid in its middle, selected. */
async function withPicture(page: Page) {
  await openBands(page);
  const { photos } = (await call(page, 'list_photos')) as {
    photos: { photoId: string }[];
  };
  const [{ photoId }] = photos;
  const other = await openImage(page, {
    name: 'other.png',
    mimeType: 'image/png',
    buffer: pixelPng(400, 300, (x, y) => [(x * 7) % 256, (y * 5) % 256, 90]),
  });
  await call(page, 'show', { what: 'photo', photoId });
  const { stepId: id } = await addLayer(page, 'layer:image', {
    photos: [other],
    fit: 'stretch',
    placement: box(0.3, 0.3, 0.4, 0.4),
  });
  await call(page, 'select', { photoId: null, id, same: null });
  await settle(page);
  return String(id);
}

const placed = async (page: Page, id: string) =>
  (await retouched(page)).find((each) => each.id === id)?.values
    .placement as Placed;

test('a ready-made warp and how much; its grid by hand; and back to the box it was', async ({
  page,
}) => {
  const id = await withPicture(page);
  const first = await placed(page, id);
  const { column } = ui(page);
  await column.locator('[data-bend="warp"]').click();
  await expect(page.locator('[data-warp-mesh="4x4"]')).toBeVisible();
  const before = await undos(page);
  await column.locator('[data-warp-style="arc"]').click();
  await expect
    .poll(async () => (await placed(page, id)).warp?.made)
    .toMatchObject({ style: 'arc', bend: 50 });
  await setLine(page, 'Bend', 20);
  expect((await placed(page, id)).warp?.made?.bend).toBe(20);
  await setLine(page, 'Bend', -40);
  expect((await placed(page, id)).warp?.made?.bend).toBe(-40);
  expect(await undos(page)).toBeGreaterThan(before);

  // By hand from there: a point goes where it is dragged.
  await column.locator('[data-warp-grid="3"]').click();
  await expect(page.locator('[data-warp-mesh="3x3"]')).toBeVisible();
  const point = page.locator('[data-warp-point="4"]');
  const at = await point.boundingBox();
  if (!at) throw new Error('no point');
  const [x, y] = [at.x + at.width / 2, at.y + at.height / 2];
  const now = await undos(page);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 40, y + 25, { steps: 8 });
  await page.mouse.up();
  const moved = await point.boundingBox();
  expect(moved?.x).toBeCloseTo(at.x + 40, 0);
  expect(moved?.y).toBeCloseTo(at.y + 25, 0);
  expect(await undos(page)).toBe(now + 1);
  const { warp } = await placed(page, id);
  expect(warp?.made).toBeUndefined();

  // What is between them goes along, and the points round it with it.
  const others = await Promise.all(
    [0, 1, 3, 4].map((k) =>
      page.locator(`[data-warp-point="${k}"]`).boundingBox(),
    ),
  );
  const [a, , , d] = others;
  if (!a || !d) throw new Error('no points');
  const mid = [(a.x + d.x) / 2 + 11, (a.y + d.y) / 2 + 11] as const;
  await page.mouse.move(...mid);
  await page.mouse.down();
  await page.mouse.move(mid[0] - 30, mid[1] - 20, { steps: 8 });
  await page.mouse.up();
  const after = await page.locator('[data-warp-point="0"]').boundingBox();
  expect(after?.x).toBeLessThan(a.x - 3);

  // The keys move one too; and it all comes off again, to the box it was.
  await point.focus();
  await page.keyboard.press('Shift+ArrowRight');
  await column.locator('[data-warp-remove]').click();
  await expect.poll(async () => (await placed(page, id)).warp).toBeUndefined();
  const last = await placed(page, id);
  for (const key of ['x', 'y', 'width', 'height'] as const) {
    expect(last[key]).toBeCloseTo(first[key], 2);
  }
});

test('its corners are dragged one by one without a key, and come back', async ({
  page,
}) => {
  const id = await withPicture(page);
  const { column } = ui(page);
  await column.locator('[data-bend="corners"]').click();
  const corner = page.locator('[data-picture-corner="1"]');
  const from = await corner.boundingBox();
  if (!from) throw new Error('no corner');
  const [x, y] = [from.x + from.width / 2, from.y + from.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 50, y + 40, { steps: 8 });
  await page.mouse.up();
  await expect
    .poll(async () => (await placed(page, id)).corners?.length)
    .toBe(8);
  const to = await corner.boundingBox();
  expect(to?.x).toBeCloseTo(from.x - 50, 0);
  expect(to?.y).toBeCloseTo(from.y + 40, 0);
  // Another thing selected: the tool is put down.
  await column.locator('[data-corners-remove]').click();
  await expect
    .poll(async () => (await placed(page, id)).corners)
    .toBeUndefined();
  await call(page, 'select', { photoId: null, id: 'source', same: null });
  await expect(page.locator('[data-corners-stage]')).toHaveCount(0);
});

test('a layer of several things bends as one', async ({ page }) => {
  await openBands(page);
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#c02020',
    placement: box(0.35, 0.35, 0.3, 0.3),
  });
  const { layers } = (await call(page, 'get_photo', {
    photoId: null,
    detail: 'layers',
  })) as { layers: { groupId?: string; contains?: unknown[] }[] };
  const board = layers.find(({ contains }) => contains)?.groupId ?? null;
  await addLayer(
    page,
    'layer:shape',
    { shape: 'ellipse', fill: '#2040c0', placement: box(0.4, 0.4, 0.2, 0.2) },
    board,
  );
  await call(page, 'select', { photoId: null, id: board, same: null });
  const { column } = ui(page);
  await column.locator('[data-bend="warp"]').click();
  await expect(page.locator('[data-warp-mesh]')).toBeVisible();
  await column.locator('[data-warp-style="flag"]').click();
  await settle(page);
  const at: XY = [600, 400];
  await page.mouse.move(...(await onScreen(page, BANDS, at)));
  const { settings } = (await call(page, 'get_photo', {
    photoId: null,
    detail: board,
  })) as { settings: { values: { placement: Placed } } };
  const { values } = settings;
  expect(values.placement.warp?.made?.style).toBe('flag');
  // Round what it draws, not the whole canvas.
  expect(values.placement.width).toBeLessThan(0.5);
});
