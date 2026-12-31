import type { Page } from '@playwright/test';
import { addLayer, call, colorsAt, start } from '../engine/agent';
import { expect, settle, stubPaper, test, ui } from '../fixtures';
import { undos } from '../masks/mask';
import { retouched } from '../retouch/retouch';
import type { XY } from '../selection/area-draw';
import {
  BLUE,
  GREEN,
  go,
  IN_BLUE,
  IN_BOTH,
  IN_GREEN,
  IN_RED,
  lit,
  parts,
  RED,
  shapesNow,
  withShapes,
} from './build-shapes';
import { penOn, SIZE, spot, undo } from './pen';

/*
 * Overlapping shapes put together, taken away, cut and linked by hand; lines
 * and grids drawn; several shapes made one from the column
 * (docs/build/items/S-52.md).
 */

const way = (page: Page, name: string) =>
  ui(page).column.locator(`[data-way="${name}"]`);

const at = (places: readonly XY[]) =>
  places.map(([x, y]): XY => [x / SIZE[0], y / SIZE[1]]);

const rgb = (hex: string) =>
  [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));

test.beforeEach(async ({ page }) => {
  await stubPaper(page);
  await start(page);
});

test('a drag joins the parts it goes through, and the shape it does not touch stays what it is', async ({
  page,
}) => {
  await penOn(page, null);
  const { green } = await withShapes(page);
  await page.keyboard.press('Shift+B');
  await expect(parts(page)).toHaveAttribute('data-parts', '4');
  const before = await undos(page);
  // What it is on is lit before it is pressed.
  await page.mouse.move(...(await spot(page, IN_BOTH)));
  await expect(lit(page)).toHaveAttribute('data-does', 'join');
  await go(page, [IN_RED, IN_BOTH], false);
  await expect
    .poll(async () => (await lit(page).getAttribute('data-lit'))?.split(' '))
    .toHaveLength(2);
  await page.mouse.up();
  await expect
    .poll(async () =>
      (await shapesNow(page)).map(({ id: _id, ...shape }) => shape),
    )
    .toEqual([
      { kind: 'path', fill: RED, from: 200, to: 600 },
      { kind: 'path', fill: BLUE, from: 600, to: 800 },
      { kind: 'shape', fill: GREEN, from: 900, to: 1100 },
    ]);
  expect((await shapesNow(page))[2].id).toBe(green);
  expect(await undos(page)).toBe(before + 1);
  expect(
    await colorsAt(page, at([IN_RED, IN_BOTH, IN_BLUE]) as [number, number][]),
  ).toEqual([rgb(RED), rgb(RED), rgb(BLUE)]);
  await undo(page);
  await expect
    .poll(async () => (await shapesNow(page)).map(({ kind }) => kind))
    .toEqual(['shape', 'shape', 'shape']);
});

test('a press takes a part away, ⌥ is the other way, and a press right after another waits its turn', async ({
  page,
}) => {
  await penOn(page, null);
  await withShapes(page);
  await page.keyboard.press('Shift+B');
  await way(page, 'take').click();
  await page.mouse.click(...(await spot(page, IN_BOTH)));
  await page.mouse.click(...(await spot(page, IN_GREEN)));
  await expect
    .poll(async () =>
      (await shapesNow(page)).map(({ fill, from, to }) => [fill, from, to]),
    )
    .toEqual([
      [RED, 200, 400],
      [BLUE, 600, 800],
    ]);
  // Held, ⌥ joins: here one part alone, which is nothing; and from the other way it takes.
  await way(page, 'join').click();
  await page.keyboard.down('Alt');
  await page.mouse.move(...(await spot(page, IN_RED)));
  await expect(lit(page)).toHaveAttribute('data-does', 'take');
  await page.mouse.down();
  await page.mouse.up();
  await page.keyboard.up('Alt');
  await expect.poll(async () => (await shapesNow(page)).length).toBe(1);
});

test('only the shapes picked together are built with, and they stay picked', async ({
  page,
}) => {
  await penOn(page, null);
  await withShapes(page);
  // Another right over the green, which is not picked.
  await page.mouse.click(...(await spot(page, IN_RED)));
  await page.keyboard.down('Shift');
  await page.mouse.click(...(await spot(page, IN_BLUE)));
  await page.keyboard.up('Shift');
  await page.keyboard.press('Shift+B');
  await expect(parts(page)).toHaveAttribute('data-parts', '3');
  await expect(ui(page).column).toContainText('On the 2 shapes selected.');
  await go(page, [IN_RED, IN_BOTH]);
  await expect
    .poll(async () => (await shapesNow(page)).map(({ kind }) => kind))
    .toEqual(['path', 'path', 'shape']);
  await expect(ui(page).column).toContainText('On the 2 shapes selected.');
  await expect(parts(page)).toHaveAttribute('data-parts', '2');
});

test('a line cuts each shape it goes across, straight with ⇧, in one undo', async ({
  page,
}) => {
  await penOn(page, null);
  await withShapes(page);
  await page.keyboard.press('Shift+B');
  await way(page, 'cut').click();
  const before = await undos(page);
  await page.keyboard.down('Shift');
  // Not quite level: ⇧ makes it so.
  await go(page, [
    [100, 400],
    [1150, 440],
  ]);
  await page.keyboard.up('Shift');
  await expect.poll(async () => (await shapesNow(page)).length).toBe(6);
  expect(await undos(page)).toBe(before + 1);
  // Each half is half as high.
  for (const { values } of (await retouched(page)).filter(
    ({ kind }) => kind === 'path',
  )) {
    const { height } = values.placement as { height: number };
    expect(height * SIZE[1]).toBeCloseTo(200, 0);
  }
  // A line beside them all cuts nothing, and says so.
  await go(page, [
    [100, 700],
    [1100, 700],
  ]);
  await expect(page.getByText('The line cut nothing')).toBeVisible();
});

test('two rings are linked by drawing round where one goes over, and it follows the ring', async ({
  page,
}) => {
  await penOn(page, null);
  const ring = async (x: number, stroke: string) =>
    String(
      (
        await addLayer(page, 'layer:shape', {
          shape: 'ellipse',
          fill: 'transparent',
          stroke,
          strokeWidth: 5,
          placement: {
            x: (x - 200) / SIZE[0],
            y: 200 / SIZE[1],
            width: 400 / SIZE[0],
            height: 400 / SIZE[1],
            rotation: 0,
          },
        })
      ).stepId,
    );
  const under = await ring(500, RED);
  await ring(740, BLUE);
  // They cross right between their middles, above and below.
  const [top, bottom]: XY[] = [
    [620, 240],
    [620, 560],
  ];
  await page.keyboard.press('Shift+B');
  await way(page, 'front').click();
  const round = ([x, y]: XY): XY[] => [
    [x - 60, y - 60],
    [x + 60, y - 60],
    [x + 60, y + 60],
    [x - 60, y + 60],
  ];
  // Nothing selected: it says what to do first.
  await call(page, 'select', { photoId: null, id: 'source', same: null });
  await go(page, round(top));
  await expect(page.getByText('Select a layer first').first()).toBeVisible();

  await call(page, 'select', { photoId: null, id: under, same: null });
  await settle(page);
  const crossings = at([top, bottom]) as [number, number][];
  expect(await colorsAt(page, crossings)).toEqual([rgb(BLUE), rgb(BLUE)]);
  const before = await undos(page);
  await go(page, round(top));
  await expect
    .poll(() => colorsAt(page, crossings))
    .toEqual([rgb(RED), rgb(BLUE)]);
  expect(await undos(page)).toBe(before + 1);
  await call(page, 'set_values', {
    photoId: null,
    stepId: under,
    values: { stroke: GREEN },
    props: null,
  });
  expect(await colorsAt(page, crossings)).toEqual([rgb(GREEN), rgb(BLUE)]);
});

test('with several picked, a button outlines what it would make, and makes that', async ({
  page,
}) => {
  await penOn(page, null);
  await withShapes(page);
  await page.mouse.click(...(await spot(page, IN_RED)));
  await page.keyboard.down('Shift');
  await page.mouse.click(...(await spot(page, IN_BLUE)));
  await page.keyboard.up('Shift');
  const button = (op: string) =>
    ui(page).column.locator(`[data-combine="${op}"]`);
  const shown = page.locator('[data-made]');
  await expect(button('unite')).toBeVisible();
  const boxes: Record<string, [number, number]> = {
    subtract: [200, 400],
    intersect: [400, 600],
    unite: [200, 800],
  };
  for (const [op, [from, to]] of Object.entries(boxes)) {
    await button(op).hover();
    await expect(shown).toHaveAttribute('data-made', op);
    const box = await shown.evaluate((part: SVGGElement) => {
      const { x, width } = part.getBBox();
      return [Math.round(x), Math.round(x + width)];
    });
    expect(box).toEqual([from, to]);
  }
  await button('unite').click();
  await expect(shown).toHaveCount(0);
  await expect
    .poll(async () =>
      (await shapesNow(page)).map(({ fill, from, to }) => [fill, from, to]),
    )
    .toEqual([
      [RED, 200, 800],
      [GREEN, 900, 1100],
    ]);
});

test('an arc, a spiral and grids are drawn by a drag, as they are set', async ({
  page,
}) => {
  await penOn(page, null);
  await page.keyboard.press('b');
  await ui(page)
    .column.getByRole('button', { name: 'Lines and grids' })
    .click();
  const drawn = async () =>
    (await retouched(page))
      .filter(({ kind }) => kind === 'path')
      .map(({ values }) => values.path as { points: unknown[] }[]);
  await go(page, [
    [100, 100],
    [300, 250],
  ]);
  await expect.poll(async () => (await drawn()).length).toBe(1);
  expect((await drawn())[0][0].points).toHaveLength(2);

  await way(page, 'grid').click();
  await ui(page)
    .column.getByRole('spinbutton', { name: 'Lines across' })
    .fill('4');
  await page.keyboard.press('Enter');
  // ⇧: a square, whatever the hand's box.
  await page.keyboard.down('Shift');
  await go(page, [
    [400, 100],
    [600, 180],
  ]);
  await page.keyboard.up('Shift');
  await expect.poll(async () => (await drawn()).length).toBe(2);
  // Its frame, four across and three down.
  expect((await drawn())[1]).toHaveLength(8);
  const grid = (await retouched(page)).at(-1)?.values.placement as {
    width: number;
    height: number;
  };
  expect(grid.width * SIZE[0]).toBeCloseTo(200, 0);
  expect(grid.height * SIZE[1]).toBeCloseTo(200, 0);

  for (const each of ['spiral', 'polar-grid']) {
    await way(page, each).click();
    await go(page, [
      [700, 400],
      [900, 600],
    ]);
  }
  await expect.poll(async () => (await drawn()).length).toBe(4);
  await undo(page);
  await expect.poll(async () => (await drawn()).length).toBe(3);
});

test('a shape is split into a grid, how many and how far apart asked for first', async ({
  page,
}) => {
  await penOn(page, null);
  await withShapes(page);
  await page.mouse.click(...(await spot(page, IN_GREEN)));
  const { column } = ui(page);
  await column.getByRole('button', { name: 'Split into grid' }).click();
  await column.getByRole('spinbutton', { name: 'Rows' }).fill('4');
  await column.getByRole('spinbutton', { name: 'Columns' }).fill('2');
  await column.getByRole('spinbutton', { name: 'Space between' }).fill('20');
  await page.keyboard.press('Enter');
  await column.getByRole('button', { name: 'Apply' }).click();
  await expect.poll(async () => (await shapesNow(page)).length).toBe(2 + 8);
  expect((await shapesNow(page)).slice(2, 4)).toMatchObject([
    { from: 900, to: 990 },
    { from: 1010, to: 1100 },
  ]);
});

test('shapes are joined and cut without a mouse', async ({ page }) => {
  await penOn(page, null);
  await withShapes(page);
  await page.keyboard.press('Shift+B');
  await expect(parts(page)).toHaveAttribute('data-parts', '4');
  // The cross comes in the middle of what shows: in both.
  await page.keyboard.press('Enter');
  await expect(lit(page)).toBeAttached();
  await page.keyboard.press('Enter');
  for (let i = 0; i < 12; i++) await page.keyboard.press('Shift+ArrowLeft');
  await page.keyboard.press('Enter');
  await expect
    .poll(
      async () =>
        (await shapesNow(page)).filter(({ kind }) => kind === 'path').length,
    )
    .toBeGreaterThan(0);
});
