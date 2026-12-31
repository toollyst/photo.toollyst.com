import type { Page } from '@playwright/test';
import { drag, penOn, press, SIZE, spot, undo } from '../design/pen';
import { call, colorsAt, start } from '../engine/agent';
import { expect, stubPaper, test, ui } from '../fixtures';
import { undos } from '../masks/mask';
import { drawn, retouched } from '../retouch/retouch';
import { put } from '../screens/column';

/*
 * Pages drawn, moved with what is on them, copied, sized, named and laid
 * out by hand; the canvas's size; trim marks (docs/build/items/S-80.md).
 */

type Board = {
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
};
type XY = [number, number];

async function open(page: Page, size: XY = SIZE) {
  await stubPaper(page);
  await start(page);
  await penOn(page, null, size);
}
const take = async (page: Page) => {
  await page.keyboard.press('Shift+A');
  await expect(
    page.getByRole('button', { name: 'Artboards on the photo' }),
  ).toBeVisible();
};
const listed = (page: Page) =>
  call(page, 'artboards', {
    photoId: null,
    which: null,
    name: null,
    rect: null,
    gap: null,
    art: null,
    action: 'list',
  }) as Promise<{
    canvas: { width: number; height: number };
    artboards: Board[];
  }>;
const boards = async (page: Page) =>
  (await listed(page)).artboards.map(({ x, y, width, height }) => [
    x,
    y,
    width,
    height,
  ]);
const near = (a: readonly number[], b: readonly number[], by = 3) => {
  expect(a).toHaveLength(b.length);
  for (const [i, n] of a.entries()) expect(Math.abs(n - b[i])).toBeLessThan(by);
};
/** Where a shape is, in pixels of a canvas. */
const shapes = async (page: Page, [width, height]: XY = SIZE) =>
  (await retouched(page))
    .filter(({ kind }) => kind === 'shape')
    .map(({ values }) => {
      const box = values.placement as Omit<Board, 'name'>;
      return [box.x * width, box.y * height].map(Math.round);
    });
const shapeAt = (x: number, y: number, fill: string) => ({
  placement: {
    x: x / 1200,
    y: y / 800,
    width: 100 / 1200,
    height: 100 / 800,
    rotation: 0,
  },
  fill,
});
const row = (page: Page, at: number) =>
  ui(page).column.locator(`[data-artboard-row="${at}"]`);

test('pages are drawn, moved with what is on them, copied and taken away, an undo each', async ({
  page,
}) => {
  await open(page);
  await put(page, 'layer:shape', shapeAt(150, 150, '#ff0000'));
  await put(page, 'layer:shape', shapeAt(900, 500, '#0000ff'));
  await drawn(page);
  await take(page);
  const before = await undos(page);
  await drag(page, [
    [100, 100],
    [500, 400],
  ]);
  await expect.poll(async () => (await boards(page)).length).toBe(1);
  near((await boards(page))[0], [100, 100, 400, 300]);
  expect(await undos(page)).toBe(before + 1);

  // Dragged by its middle: the red one goes along, the blue one doesn't.
  await page.keyboard.down('Control');
  await drag(page, [
    [400, 300],
    [460, 350],
    [500, 380],
  ]);
  await page.keyboard.up('Control');
  near((await boards(page))[0], [200, 180, 400, 300]);
  expect(await undos(page)).toBe(before + 2);
  const [red, blue] = await shapes(page);
  near(red, [250, 230]);
  near(blue, [900, 500]);

  // With ⌥ a copy goes, what is on it too.
  await page.keyboard.down('Alt');
  await page.keyboard.down('Control');
  await drag(page, [
    [400, 300],
    [600, 500],
    [700, 620],
  ]);
  await page.keyboard.up('Control');
  await page.keyboard.up('Alt');
  await expect.poll(async () => (await boards(page)).length).toBe(2);
  near((await boards(page))[0], [200, 180, 400, 300]);
  near((await boards(page))[1], [500, 500, 400, 300]);
  expect(await shapes(page)).toHaveLength(3);
  expect(await undos(page)).toBe(before + 3);
  await page.screenshot({ path: 'test-results/artboards.png' });

  // Escape takes a drag back.
  await page.mouse.move(...(await spot(page, [700, 700])));
  await page.mouse.down();
  await page.mouse.move(...(await spot(page, [900, 720])), { steps: 3 });
  await page.keyboard.press('Escape');
  await page.mouse.up();
  near((await boards(page))[1], [500, 500, 400, 300]);
  expect(await undos(page)).toBe(before + 3);

  await page.keyboard.press('Backspace');
  await expect.poll(async () => (await boards(page)).length).toBe(1);
  expect(await shapes(page)).toHaveLength(3);
  for (const count of [2, 1]) {
    await undo(page);
    await expect.poll(async () => (await boards(page)).length).toBe(count);
  }
  near(red, (await shapes(page))[0]);
});

test('one more goes beside, and the canvas grows round what is dragged past it', async ({
  page,
}) => {
  await open(page);
  await take(page);
  const side = (name: string) => page.locator(`[data-artboard-side="${name}"]`);
  await side('right').click();
  await expect.poll(async () => (await boards(page)).length).toBe(2);
  expect(await boards(page)).toEqual([
    [0, 0, 1200, 800],
    [1300, 0, 1200, 800],
  ]);
  expect((await listed(page)).canvas).toEqual({ width: 2500, height: 800 });
  await side('up').click();
  // Above: what is there moves down with the canvas.
  await expect
    .poll(() => boards(page))
    .toEqual([
      [0, 900, 1200, 800],
      [1300, 900, 1200, 800],
      [1300, 0, 1200, 800],
    ]);
  expect((await listed(page)).canvas).toEqual({ width: 2500, height: 1700 });
  // One step holds the canvas, from whichever side it grew.
  const steps = JSON.stringify(
    await call(page, 'get_photo', { photoId: null, detail: 'layers' }),
  );
  expect(steps.match(/layer:canvas/g)).toHaveLength(1);
  await undo(page);
  await expect.poll(async () => (await boards(page)).length).toBe(2);
  expect((await listed(page)).canvas).toEqual({ width: 2500, height: 800 });
});

test('the list names, orders, sizes and lays them out', async ({ page }) => {
  await open(page);
  await take(page);
  const { column } = ui(page);
  await column.getByRole('button', { name: 'New artboard' }).click();
  await column.getByRole('button', { name: 'New artboard' }).click();
  await expect(row(page, 2)).toBeVisible();

  await row(page, 0).dblclick();
  await column.getByRole('textbox', { name: 'Name' }).fill('Cover');
  await page.keyboard.press('Enter');
  await expect(row(page, 0)).toContainText('Cover');

  // Two at once.
  await row(page, 0).click();
  await row(page, 1).click({ modifiers: ['Shift'] });
  await column.getByRole('textbox', { name: 'Width' }).fill('600');
  await page.keyboard.press('Enter');
  await expect
    .poll(async () => (await boards(page)).map(([, , width]) => width))
    .toEqual([600, 600, 1200]);
  await column.getByRole('button', { name: 'Turn on its side' }).click();
  await expect
    .poll(async () => (await boards(page)).map(([, , w, h]) => [w, h]))
    .toEqual([
      [800, 600],
      [800, 600],
      [1200, 800],
    ]);

  const grip = column.getByRole('button', { name: 'Move Cover' });
  await grip.focus();
  await page.keyboard.press('ArrowDown');
  await expect(row(page, 1)).toContainText('Cover');
  await expect(row(page, 1)).toHaveAttribute('aria-pressed', 'true');

  await column.getByRole('button', { name: 'Lay out in rows' }).click();
  const columns = column.getByRole('spinbutton', { name: 'Columns' });
  await columns.fill('1');
  await columns.press('Enter');
  await expect
    .poll(async () => (await boards(page)).map(([x, y]) => [x, y]))
    .toEqual([
      [0, 0],
      [0, 700],
      [0, 1400],
    ]);
  await page.screenshot({ path: 'test-results/artboard-list.png' });
});

test('a side is dragged, what is on the page staying; with ⇧ it keeps its shape', async ({
  page,
}) => {
  await open(page);
  await put(page, 'layer:shape', shapeAt(150, 150, '#ff0000'));
  await drawn(page);
  await take(page);
  await drag(page, [
    [100, 100],
    [500, 400],
  ]);
  await expect.poll(async () => (await boards(page)).length).toBe(1);
  const handle = async (signs: string, to: XY, keys: string[] = []) => {
    const at = await page
      .locator(`[data-box-handle="artboard ${signs}"]`)
      .boundingBox();
    if (!at) throw new Error('no handle');
    for (const key of keys) await page.keyboard.down(key);
    await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
    await page.mouse.down();
    await page.mouse.move(...(await spot(page, to)), { steps: 4 });
    await page.mouse.up();
    for (const key of keys) await page.keyboard.up(key);
  };
  await handle('1 0', [700, 250], ['Control']);
  near((await boards(page))[0], [100, 100, 600, 300], 4);
  near((await shapes(page))[0], [150, 150]);
  await handle('1 1', [400, 250], ['Control', 'Shift']);
  const [[, , width, height]] = await boards(page);
  expect(width / height).toBeCloseTo(2, 1);
  // A press beside it lets go of it.
  await press(page, [1000, 700]);
  await expect(page.locator('[data-box-handle]')).toHaveCount(0);
});

const feature = (page: Page, id: string) =>
  ui(page).column.locator(`[data-feature="${id}"]`);

test('the canvas grows and is cut about each of nine points as its edge showed', async ({
  page,
}) => {
  await open(page);
  await put(page, 'layer:shape', shapeAt(600, 400, '#ff0000'));
  await drawn(page);
  await call(page, 'select', { photoId: null, id: 'source', same: null });
  const names = [
    'Top left',
    'Top',
    'Top right',
    'Left',
    'Center',
    'Right',
    'Bottom left',
    'Bottom',
    'Bottom right',
  ];
  const { column } = ui(page);
  for (const [i, name] of names.entries()) {
    // Wider and lower by turns, so both ways are seen.
    const [width, height] = i % 2 ? [1000, 1100] : [1500, 700];
    await feature(page, 'canvas-size').click();
    const set = async (side: string, to: number) => {
      const field = column.getByRole('textbox', { name: side });
      await field.fill(String(to));
      await field.press('Enter');
    };
    await set('Width', width);
    await set('Height', height);
    await column.getByRole('radio', { name, exact: true }).click();
    const edge = page.locator('[data-made="canvas-size"] path').first();
    const [x, y] = [
      ((1200 - width) * (i % 3)) / 2,
      ((800 - height) * Math.floor(i / 3)) / 2,
    ];
    await expect
      .poll(async () =>
        (await edge.getAttribute('d'))
          ?.match(/-?[\d.]+/g)
          ?.slice(0, 2)
          .map(Number),
      )
      // −0 is 0.
      .toEqual([x + 0, y + 0]);
    await column.getByRole('button', { name: 'Apply' }).click();
    await expect
      .poll(async () => (await listed(page)).canvas)
      .toEqual({ width, height });
    // What is on it is where the edge said.
    near((await shapes(page, [width, height]))[0], [600 - x, 400 - y]);
    await undo(page);
    await expect
      .poll(async () => (await listed(page)).canvas)
      .toEqual({ width: 1200, height: 800 });
  }
});

test('trim marks go round what is selected, as they showed', async ({
  page,
}) => {
  await open(page);
  await put(page, 'layer:shape', shapeAt(600, 400, '#ff0000'));
  await drawn(page);
  await feature(page, 'trim-marks').click();
  const { column } = ui(page);
  const marks = page.locator('[data-made="trim-marks"] path').first();
  await expect(marks).toBeAttached();
  // Eight lines; Japan's twelve, and a cross at each side.
  const lines = async () =>
    (await marks.getAttribute('d'))?.match(/M/g)?.length;
  await expect.poll(lines).toBe(8);
  await column.getByRole('switch', { name: 'Japanese marks' }).click();
  await expect.poll(lines).toBe(20);
  await column.getByRole('button', { name: 'Apply' }).click();
  await expect
    .poll(
      async () =>
        (await retouched(page)).filter(({ kind }) => kind === 'path').length,
    )
    .toBe(1);
  await page.screenshot({ path: 'test-results/trim-marks.png' });
});

test('an agent moves, copies and lays them out with what is on them', async ({
  page,
}) => {
  await open(page);
  await put(page, 'layer:shape', shapeAt(150, 150, '#ff0000'));
  const pages = (args: Record<string, unknown>) =>
    call(page, 'artboards', {
      photoId: null,
      which: null,
      name: null,
      rect: null,
      gap: null,
      art: null,
      ...args,
    });
  const arrange = (args: Record<string, unknown>) =>
    call(page, 'arrange_artboards', {
      photoId: null,
      which: null,
      by: null,
      columns: null,
      gap: null,
      art: null,
      ...args,
    });
  await pages({ action: 'add' });
  await arrange({ action: 'copy', which: [0] });
  expect(await boards(page)).toEqual([
    [0, 0, 1200, 800],
    [1300, 0, 1200, 800],
    [2600, 0, 1200, 800],
  ]);
  expect(await shapes(page, [3800, 800])).toEqual([
    [150, 150],
    [2750, 150],
  ]);
  await arrange({ action: 'rows', columns: 1, gap: 50 });
  expect(await boards(page)).toEqual([
    [0, 0, 1200, 800],
    [0, 850, 1200, 800],
    [0, 1700, 1200, 800],
  ]);
  expect(await shapes(page, [3800, 2500])).toEqual([
    [150, 150],
    [150, 1850],
  ]);
});

test('a page made twice as large, what is on it is too: the same picture, an undo', async ({
  page,
}) => {
  await open(page);
  await put(page, 'layer:shape', {
    ...shapeAt(150, 150, '#ff0000'),
    stroke: '#00aa00',
    strokeWidth: 2.5,
    strokeAlign: 'inside',
  });
  await put(page, 'layer:shape', {
    ...shapeAt(330, 210, '#0000ff'),
    shape: 'ellipse',
  });
  await put(page, 'layer:shape', shapeAt(1050, 20, '#ffff00'));
  await drawn(page);
  await take(page);
  await drag(page, [
    [100, 100],
    [500, 400],
  ]);
  await expect.poll(async () => (await boards(page)).length).toBe(1);
  await call(page, 'artboards', {
    photoId: null,
    which: 0,
    name: null,
    rect: [100, 100, 400, 300],
    gap: null,
    art: null,
    action: 'change',
  });
  /** What the page, which is what is saved, shows all over it. */
  const seen = () =>
    colorsAt(
      page,
      Array.from({ length: 40 * 30 }, (_, i): [number, number] => [
        ((i % 40) + 0.5) / 40,
        (Math.floor(i / 40) + 0.5) / 30,
      ]),
    );
  await drawn(page);
  const was = await seen();
  const before = await undos(page);
  const { column } = ui(page);
  await column.getByRole('switch', { name: 'And is scaled with it' }).click();
  const width = column.getByRole('textbox', { name: 'Width' });
  await width.fill('800');
  await width.press('Enter');
  // Its other side goes with it.
  await expect
    .poll(async () => (await boards(page))[0])
    .toEqual([100, 100, 800, 600]);
  expect(await undos(page)).toBe(before + 1);
  await drawn(page);
  const now = await seen();
  expect(new Set(was.map(String)).size).toBeGreaterThan(3);
  const differ = now.filter((color, i) =>
    color.some((value, c) => Math.abs(value - was[i][c]) > 2),
  );
  // But where an edge is softer than twice as large.
  expect(differ.length).toBeLessThan(was.length / 100);
  // What isn't on the page is as it was.
  near((await shapes(page))[2], [1050, 20]);
  await width.blur();
  await undo(page);
  await expect
    .poll(async () => (await boards(page))[0])
    .toEqual([100, 100, 400, 300]);
  expect((await shapes(page)).map(([x]) => x)).toEqual([150, 330, 1050]);
});
