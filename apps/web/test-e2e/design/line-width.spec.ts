import type { Page } from '@playwright/test';
import { call, colorsAt, start } from '../engine/agent';
import { expect, settle, stubPaper, test, ui } from '../fixtures';
import { undos } from '../masks/mask';
import { retouched } from '../retouch/retouch';
import { areaStage, type XY } from '../selection/area-draw';
import { share } from './paint-bucket';
import { drag, paths, penOn, press, spot, undo, withPath } from './pen';
import { apart } from './svg-apart';

/*
 * A line's outline from the column, its width pulled on the photo, and the
 * path commands that ask for a value, seen before they are made
 * (docs/build/items/S-53.md).
 */

/** A straight line 200–1000 px across at 400 px, 40 px wide. */
const LINE = {
  path: [
    {
      closed: false,
      points: [
        { x: 0, y: 0.5 },
        { x: 1, y: 0.5 },
      ],
    },
  ],
  placement: {
    x: 200 / 1200,
    y: 0.375,
    width: 800 / 1200,
    height: 0.25,
    rotation: 0,
  },
  fill: 'transparent',
  stroke: '#cc0000',
  strokeWidth: 5,
};

type Width = { at: number; width: number };

const valuesOf = async (page: Page, id: string) => {
  const layer = (await retouched(page)).find((each) => each.id === id);
  return layer?.values as Record<string, unknown>;
};
const widths = async (page: Page, id: string) =>
  (((await valuesOf(page, id)).widthPoints ?? []) as Width[]).map(
    ({ at, width }) => [Math.round(at), Math.round(width)],
  );

const values = (page: Page) => ui(page).column;
const form = (page: Page, id: string) =>
  values(page).locator(`[data-feature="${id}"]`);
const made = (page: Page) => page.locator('[data-made]');
const numberOf = (page: Page, name: string) =>
  values(page).getByRole('spinbutton', { name });

/** Opens what a feature asks for. */
async function openForm(page: Page, id: string) {
  await form(page, id).click();
  await expect(
    values(page).getByRole('button', { name: 'Apply' }),
  ).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await stubPaper(page);
  await start(page);
});

test('a line pulled wider in its middle is one undo, and its SVG is the photo', async ({
  page,
}) => {
  await penOn(page, null);
  const id = await withPath(page, LINE);
  await settle(page);
  await page.keyboard.press('Shift+T');
  const before = await undos(page);
  await drag(page, [
    [600, 380],
    [600, 360],
    [600, 340],
  ]);
  // 40 px wide, its edge pulled out by 40: three times as wide there, and as it was a quarter of the line off.
  await expect
    .poll(() => widths(page, id))
    .toEqual([
      [25, 100],
      [50, 300],
      [75, 100],
    ]);
  expect(await undos(page)).toBe(before + 1);
  await settle(page);
  const { differ, line } = await apart(page);
  expect(line).toBeGreaterThan(20_000);
  expect(differ).toBeLessThan(line / 500);
  await undo(page);
  await expect.poll(() => widths(page, id)).toEqual([]);
});

test('with ⌥ only the side it is pulled from is wider: the other edge is the same to the pixel', async ({
  page,
}) => {
  await penOn(page, null);
  const id = await withPath(page, LINE);
  await settle(page);
  await page.keyboard.press('Shift+T');
  /** The rows under the line, its lower edge in them, all along it. */
  const under = share(
    Array.from({ length: 40 }, (_, i): [number, number][] =>
      [416, 418, 419, 420, 421, 422, 430].map((y) => [205 + 20 * i, y]),
    ).flat(),
  );
  const was = await colorsAt(page, under);
  await page.keyboard.down('Alt');
  await drag(page, [
    [600, 380],
    [600, 360],
    [600, 340],
  ]);
  await page.keyboard.up('Alt');
  // Its upper side goes from 20 px to 60, its lower stays: the right as it runs.
  await expect
    .poll(async () => (await valuesOf(page, id)).widthPoints)
    .toEqual([
      { at: 25, width: 100 },
      { at: 50, width: 200, one: 50 },
      { at: 75, width: 100 },
    ]);
  await settle(page);
  expect(await colorsAt(page, under)).toEqual(was);
  const [above, past] = await colorsAt(
    page,
    share([
      [600, 344],
      [600, 336],
    ]),
  );
  expect(above).toEqual([0xcc, 0, 0]);
  expect(past).not.toEqual(above);
  const { differ, line } = await apart(page);
  expect(differ).toBeLessThan(line / 500);

  // By its numbers, and by a pull without the key.
  await expect(numberOf(page, 'Left of the line')).toHaveValue('60');
  await numberOf(page, 'Right of the line').fill('0');
  await numberOf(page, 'Right of the line').press('Enter');
  await expect
    .poll(async () => (await valuesOf(page, id)).widthPoints)
    .toMatchObject([{}, { width: 150, one: 0 }, {}]);
  await values(page).locator('[data-one-side]').click();
  await drag(page, [
    [600, 344],
    [600, 354],
    [600, 364],
  ]);
  await expect
    .poll(async () => (await valuesOf(page, id)).widthPoints)
    .toMatchObject([{}, { width: 100, one: 0 }, {}]);
  await page.keyboard.press('Alt+ArrowDown');
  await expect
    .poll(async () => (await valuesOf(page, id)).widthPoints)
    .toMatchObject([{}, { width: 100, one: 0 }, {}]);
  await page.keyboard.press('Alt+ArrowUp');
  await expect
    .poll(async () => (await valuesOf(page, id)).widthPoints)
    .toMatchObject([{}, { width: 102.5, one: 2.5 }, {}]);
});

test('places are put by a press, moved along the line, taken away, and typed', async ({
  page,
}) => {
  await penOn(page, null);
  const id = await withPath(page, LINE);
  await page.keyboard.press('Shift+T');
  await numberOf(page, 'Reaches').fill('10');
  await numberOf(page, 'Reaches').press('Enter');
  await press(page, [600, 400]);
  await expect
    .poll(() => widths(page, id))
    .toEqual([
      [40, 100],
      [50, 100],
      [60, 100],
    ]);
  // Near an end nothing holds it there.
  await press(page, [960, 400]);
  await expect
    .poll(() => widths(page, id))
    .toEqual([
      [40, 100],
      [50, 100],
      [60, 100],
      [85, 100],
      [95, 100],
    ]);
  await numberOf(page, 'Width here').fill('10');
  await numberOf(page, 'Width here').press('Enter');
  await expect
    .poll(async () => (await widths(page, id)).at(-1))
    .toEqual([95, 25]);
  // Along the line it goes to another place, as wide as it was, no further than the next.
  await drag(page, [
    [960, 400],
    [930, 402],
    [900, 404],
  ]);
  await expect
    .poll(async () => (await widths(page, id)).at(-1))
    .toEqual([88, 25]);
  await page.keyboard.press('Delete');
  // Where nothing left changes the line, it is even.
  await expect.poll(() => widths(page, id)).toEqual([]);
  await press(page, [600, 400]);
  await expect.poll(async () => (await widths(page, id)).length).toBe(3);
  await values(page).getByRole('button', { name: 'Make even' }).click();
  await expect.poll(() => widths(page, id)).toEqual([]);
  expect((await valuesOf(page, id)).widthProfile).toBe('uniform');
});

test('by key: a cross puts a place, the arrows make it wider and move it, `.` goes to the next', async ({
  page,
}) => {
  await penOn(page, null);
  const id = await withPath(page, LINE);
  await page.keyboard.press('Shift+T');
  await areaStage(page).focus();
  // The cross comes up in the middle of the photo, on the line.
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  const place = async () => (await widths(page, id))[1];
  await expect.poll(place).toEqual([50, 100]);
  // To the one before, and on to it again.
  await page.keyboard.press(',');
  await expect(numberOf(page, 'Along the line')).toHaveValue('25');
  await page.keyboard.press('.');
  await expect(numberOf(page, 'Along the line')).toHaveValue('50');
  for (let i = 0; i < 2; i++) await page.keyboard.press('Shift+ArrowUp');
  await expect.poll(place).toEqual([50, 150]);
  await page.keyboard.press('Shift+ArrowRight');
  await expect.poll(place).toEqual([60, 150]);
  await page.keyboard.press('Delete');
  await expect.poll(() => widths(page, id)).toEqual([]);
});

test('the width of a border goes on round it, with no step where it begins', async ({
  page,
}) => {
  await penOn(page, null);
  const { stepId } = await call(page, 'add_layer', {
    photoId: null,
    toolId: 'layer:shape',
    values: {
      shape: 'rect',
      fill: 'transparent',
      stroke: '#cc0000',
      strokeWidth: 5,
      placement: { x: 0.25, y: 0.25, width: 0.5, height: 0.5, rotation: 0 },
    },
  });
  await call(page, 'select', { photoId: null, id: stepId, same: null });
  await page.keyboard.press('Shift+T');
  // Beside its first corner, on the side that comes after it.
  await drag(page, [
    [320, 220],
    [320, 200],
    [320, 180],
  ]);
  const id = String(stepId);
  await expect.poll(async () => (await widths(page, id)).length).toBe(3);
  const points = await widths(page, id);
  // A quarter of the way round before it is near its end.
  expect(points[2][0]).toBeGreaterThan(75);
  await settle(page);
  const { differ, line } = await apart(page);
  expect(line).toBeGreaterThan(20_000);
  expect(differ).toBeLessThan(line / 500);
});

test('a drag from a shape of width set goes on from it', async ({ page }) => {
  await penOn(page, null);
  const id = await withPath(page, { ...LINE, widthProfile: 'taper-end' });
  await page.keyboard.press('Shift+T');
  const count = page.locator('[data-width-line]');
  await expect(count).toBeAttached();
  const had = Number(await count.getAttribute('data-width-line'));
  expect(had).toBeGreaterThan(0);
  await press(page, [500, 400]);
  await expect
    .poll(async () => (await widths(page, id)).length)
    .toBeGreaterThan(had);
  // Still thin at its end.
  expect((await widths(page, id)).at(-1)?.[1]).toBeLessThan(5);
  expect((await valuesOf(page, id)).widthProfile).toBe('custom');
});

test('an arrow, a dashed border and a brush-like line are made in the column alone', async ({
  page,
}) => {
  await penOn(page, null);
  const id = await withPath(page, LINE);
  const outline = values(page).locator('[data-outline]');
  await outline.getByRole('button', { name: /^End arrow/ }).click();
  await page.getByRole('menuitemradio', { name: 'Triangle' }).click();
  await expect
    .poll(async () => (await valuesOf(page, id)).arrowEnd)
    .toBe('triangle');
  await outline.getByRole('button', { name: 'Swap the ends' }).click();
  await expect
    .poll(async () => {
      const { arrowStart, arrowEnd } = await valuesOf(page, id);
      return [arrowStart, arrowEnd];
    })
    .toEqual(['triangle', 'none']);
  await outline.locator('[data-pick="lens"]').click();
  await expect
    .poll(async () => (await valuesOf(page, id)).widthProfile)
    .toBe('lens');
  // What such a line can't have is off, and says why.
  await expect(outline.locator('[data-pick="dashed"]')).toBeDisabled();
  await expect(outline).toContainText('A line whose width changes is solid');

  const { stepId } = await call(page, 'add_layer', {
    photoId: null,
    toolId: 'layer:shape',
    values: {
      shape: 'rect',
      fill: '#8899aa',
      placement: { x: 0.1, y: 0.1, width: 0.3, height: 0.2, rotation: 0 },
    },
  });
  await call(page, 'select', { photoId: null, id: stepId, same: null });
  await outline.getByRole('button', { name: 'Outline', exact: true }).click();
  await outline.locator('[data-pick="dashed"]').click();
  await outline.locator('[data-pick="inside"]').click();
  await expect
    .poll(async () => {
      const { strokeWidth, dash, strokeAlign } = await valuesOf(
        page,
        String(stepId),
      );
      return [strokeWidth, dash, strokeAlign];
    })
    .toEqual([1, 'dashed', 'inside']);
});

test('offset and simplify show what they make before it is made, and make just that', async ({
  page,
}) => {
  await penOn(page, null);
  const zigzag = Array.from({ length: 41 }, (_, i) => ({
    x: i / 40,
    y: 0.5 + (i % 2 ? 0.01 : -0.01),
  }));
  const id = await withPath(page, {
    ...LINE,
    path: [{ closed: false, points: zigzag }],
  });
  await openForm(page, 'simplify-path');
  await expect(made(page)).toHaveAttribute('data-made', 'simplify-path');
  await numberOf(page, 'May stray').fill('12');
  await numberOf(page, 'May stray').press('Enter');
  await expect(values(page)).toContainText(/41 points → \d\b/);
  const seen = await boxOf(page);
  const said = await values(page)
    .getByText(/41 points →/)
    .textContent();
  const before = await undos(page);
  expect((await paths(page))[0].path[0].points).toHaveLength(41);
  await values(page).getByRole('button', { name: 'Apply' }).click();
  await expect(made(page)).toHaveCount(0);
  const after = Number(said?.match(/(\d+)$/)?.[1]);
  await expect
    .poll(async () => (await paths(page))[0].path[0].points.length)
    .toBe(after);
  expect(await undos(page)).toBe(before + 1);
  const { points } = (await paths(page))[0].path[0];
  expect(Math.min(...points.map(({ x }) => x))).toBeCloseTo(seen[0], -1);
  expect(Math.max(...points.map(({ x }) => x))).toBeCloseTo(seen[1], -1);

  const { stepId } = await call(page, 'add_layer', {
    photoId: null,
    toolId: 'layer:shape',
    values: {
      shape: 'rect',
      fill: '#0055cc',
      placement: { x: 0.25, y: 0.25, width: 0.5, height: 0.5, rotation: 0 },
    },
  });
  await call(page, 'select', { photoId: null, id: stepId, same: null });
  await openForm(page, 'offset-path');
  const distance = numberOf(page, 'Distance');
  await distance.fill('50');
  await distance.press('Enter');
  await expect.poll(() => boxOf(page)).toEqual([250, 950]);
  await distance.fill('-250');
  await distance.press('Enter');
  await expect(values(page)).toContainText('Nothing would be left');
  await expect(made(page)).toHaveCount(0);
  await distance.fill('-50');
  await distance.press('Enter');
  await expect.poll(() => boxOf(page)).toEqual([350, 850]);
  await values(page).getByRole('button', { name: 'Apply' }).click();
  await expect
    .poll(async () => {
      const all = await paths(page);
      const xs = all.at(-1)?.path[0].points.map(({ x }) => Math.round(x)) ?? [];
      return [Math.min(...xs), Math.max(...xs)];
    })
    .toEqual([350, 850]);
  expect(id).toBeTruthy();
});

/** Where across the photo what would be made is, px. */
const boxOf = (page: Page) =>
  made(page).evaluate((part: SVGGElement) => {
    const { x, width } = part.getBBox();
    return [Math.round(x), Math.round(x + width)];
  });

test('the brush goes along a path, thin at both ends, and stays strokes', async ({
  page,
}) => {
  await penOn(page, null);
  await withPath(page, { ...LINE, strokeWidth: 0 });
  await openForm(page, 'stroke-path');
  await numberOf(page, 'Brush size').fill('24');
  await numberOf(page, 'Brush size').press('Enter');
  await values(page).getByRole('switch', { name: 'Thin at both ends' }).click();
  const before = await undos(page);
  await values(page).getByRole('button', { name: 'Apply' }).click();
  await expect
    .poll(async () => {
      const paint = (await retouched(page)).find(
        ({ kind }) => kind === 'paint',
      );
      const [stroke] = (paint?.values.strokes ?? []) as {
        size: number;
        pressure: number[];
      }[];
      return stroke && [stroke.size, stroke.pressure[0]];
    })
    .toEqual([3, 0]);
  expect(await undos(page)).toBe(before + 1);
});

test('a press off the line goes to the line pressed, and Escape lets the place go', async ({
  page,
}) => {
  await penOn(page, null);
  await withPath(page, LINE);
  const other = await withPath(page, {
    ...LINE,
    placement: { x: 0.2, y: 0.1, width: 0.6, height: 0.1, rotation: 0 },
  });
  await page.keyboard.press('Shift+T');
  await press(page, [600, 400]);
  await press(page, [600, 400]);
  const first = (await paths(page))[0].id;
  expect(first).not.toBe(other);
  await expect.poll(async () => (await widths(page, first)).length).toBe(3);
  expect(await widths(page, other)).toEqual([]);
  await expect(numberOf(page, 'Width here')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(numberOf(page, 'Width here')).toHaveCount(0);
  const at: XY = [600, 400];
  await page.mouse.move(...(await spot(page, at)));
});
