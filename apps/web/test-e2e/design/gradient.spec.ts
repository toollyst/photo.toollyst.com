import type { Page } from '@playwright/test';
import { addLayer, call, colorsAt, start } from '../engine/agent';
import { expect, settle, stubPaper, test, ui } from '../fixtures';
import { undos } from '../masks/mask';
import { retouched } from '../retouch/retouch';
import { areaStage } from '../selection/area-draw';
import { drag, penOn, press, spot, undo } from './pen';
import { apart } from './svg-apart';

/*
 * A gradient dragged on the photo: its line, the colors of a freeform one,
 * and a mesh (docs/build/items/S-54.md).
 */

const column = (page: Page) => ui(page).column;
const picker = (page: Page) => page.locator('[data-color-picker]');
const valuesOf = async (page: Page, id: string) =>
  (await retouched(page)).find((each) => each.id === id)?.values as Record<
    string,
    unknown
  >;

/** A box 300–900 by 200–600 px, orange to blue. */
async function withBox(page: Page, values: Record<string, unknown> = {}) {
  const { stepId } = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff8800',
    fillEnd: '#0033cc',
    fillStyle: 'gradient',
    strokeWidth: 0,
    placement: { x: 0.25, y: 0.25, width: 0.5, height: 0.5, rotation: 0 },
    ...values,
  });
  const id = String(stepId);
  await call(page, 'select', { photoId: null, id, same: null });
  await settle(page);
  return id;
}

const near = (a: readonly number[], b: readonly number[], by = 6) =>
  a.every((each, i) => Math.abs(each - b[i]) <= by);
/** Colors at pixels of the photo. */
const at = (page: Page, places: [number, number][]) =>
  colorsAt(
    page,
    places.map(([x, y]) => [x / 1200, y / 800]),
  );

test.beforeEach(async ({ page }) => {
  await stubPaper(page);
  await start(page);
  await penOn(page, null);
});

test('drawn over a shape, a gradient’s first and last colors are where the line starts and ends, in its SVG too', async ({
  page,
}) => {
  const id = await withBox(page, { fillStyle: 'solid' });
  await page.keyboard.press('g');
  const before = await undos(page);
  await drag(page, [
    [400, 300],
    [600, 400],
    [800, 500],
  ]);
  await settle(page);
  expect(await undos(page)).toBe(before + 1);
  expect((await valuesOf(page, id)).fillStyle).toBe('gradient');
  const [first, before1, last, after] = await at(page, [
    [402, 301],
    [310, 210],
    [798, 499],
    [890, 590],
  ]);
  expect(near(first, [255, 136, 0])).toBe(true);
  // It goes on in its first color before the line, and in its last after it.
  expect(near(before1, [255, 136, 0], 2)).toBe(true);
  expect(near(last, [0, 51, 204])).toBe(true);
  expect(near(after, [0, 51, 204], 2)).toBe(true);
  expect((await apart(page)).differ).toBeLessThan(200);

  // The line stays where it was drawn, off the middle too; an end is moved by itself.
  await drag(page, [
    [800, 500],
    [700, 450],
    [600, 400],
  ]);
  await settle(page);
  const [middle, end] = await at(page, [
    [402, 301],
    [602, 401],
  ]);
  expect(near(middle, [255, 136, 0])).toBe(true);
  expect(near(end, [0, 51, 204])).toBe(true);
  await undo(page);
  await undo(page);
  await expect
    .poll(async () => (await valuesOf(page, id)).fillStyle)
    .toBe('solid');
});

test('a color is put where the line is pressed, moved along it, and taken away; Escape gives a drag up', async ({
  page,
}) => {
  const id = await withBox(page);
  await page.keyboard.press('g');
  const stops = async () => (await valuesOf(page, id)).fillStops;
  // Straight down the middle: half way.
  await press(page, [600, 400]);
  await expect
    .poll(stops)
    .toEqual([{ at: 50, color: expect.stringMatching(/^#/) }]);
  await column(page).locator('[data-gradient] [data-color]').click();
  const hex = picker(page).getByRole('textbox', { name: 'HEX' });
  await hex.fill('#ffffff');
  await page.keyboard.press('Escape');
  await expect.poll(stops).toEqual([{ at: 50, color: '#ffffff' }]);
  const before = await undos(page);
  await drag(page, [
    [600, 400],
    [610, 350],
    [600, 300],
  ]);
  await expect.poll(stops).toEqual([{ at: 25, color: '#ffffff' }]);
  expect(await undos(page)).toBe(before + 1);

  await page.mouse.move(...(await spot(page, [600, 300])));
  await page.mouse.down();
  await page.mouse.move(...(await spot(page, [600, 500])), { steps: 4 });
  await expect.poll(stops).toEqual([{ at: 75, color: '#ffffff' }]);
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect.poll(stops).toEqual([{ at: 25, color: '#ffffff' }]);
  expect(await undos(page)).toBe(before + 1);

  // By key: along the line, to the next, and away.
  await page.keyboard.press('Shift+ArrowRight');
  await expect.poll(stops).toEqual([{ at: 35, color: '#ffffff' }]);
  await page.keyboard.press('.');
  await expect(
    column(page).getByRole('button', { name: 'Color 3 at 100%' }),
  ).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press(',');
  await page.keyboard.press('Delete');
  await expect.poll(stops).toEqual([]);
});

test('a round one is moved whole by its middle and turned by its edge', async ({
  page,
}) => {
  const id = await withBox(page, { fillStyle: 'radial' });
  await page.keyboard.press('g');
  await drag(page, [
    [600, 400],
    [500, 350],
    [450, 300],
  ]);
  await settle(page);
  const [middle] = await at(page, [[450, 300]]);
  expect(near(middle, [255, 136, 0])).toBe(true);
  const { fillCenterX, fillCenterY } = await valuesOf(page, id);
  expect([fillCenterX, fillCenterY]).toEqual([25, 25]);
  expect((await apart(page)).differ).toBeLessThan(200);
});

test('a gradient over the whole photo is drawn from where it is wanted to where', async ({
  page,
}) => {
  const { stepId } = await addLayer(page, 'layer:gradient', {
    from: '#ff0000',
    to: '#0000ff',
  });
  await call(page, 'select', { photoId: null, id: String(stepId), same: null });
  await settle(page);
  await page.keyboard.press('g');
  await expect(page.locator('[data-gradient-line]')).toBeAttached();
  await drag(page, [
    [200, 200],
    [300, 300],
    [400, 400],
  ]);
  await settle(page);
  const [first, last, far] = await at(page, [
    [200, 200],
    [400, 400],
    [1100, 700],
  ]);
  expect(near(first, [255, 0, 0], 4)).toBe(true);
  expect(near(last, [0, 0, 255], 4)).toBe(true);
  expect(near(far, [0, 0, 255], 2)).toBe(true);
});

test('the colors of a freeform gradient are put by a press, moved, spread by their ring and taken away', async ({
  page,
}) => {
  const id = await withBox(page);
  await column(page).getByRole('button', { name: 'Freeform gradient' }).click();
  await column(page).locator('[data-take-tool="gradient"]').click();
  const points = async () =>
    (
      ((await valuesOf(page, id)).fillPoints ?? []) as {
        x: number;
        y: number;
        spread: number;
        color: string;
      }[]
    ).map(({ x, y, spread }) =>
      [x, y, spread / 100].map((each) => Math.round(each * 100) / 100),
    );
  const count = await undos(page);
  await press(page, [750, 300]);
  await expect.poll(points).toEqual([
    [0.2, 0.2, 0.5],
    [0.8, 0.8, 0.5],
    [0.75, 0.25, 0.5],
  ]);
  expect(await undos(page)).toBe(count + 1);
  const swatch = column(page).getByRole('button', { name: /^Color 3: / });
  await swatch.click();
  await picker(page).getByRole('textbox', { name: 'HEX' }).fill('#00ff00');
  await page.keyboard.press('Escape');
  await settle(page);
  const [green] = await at(page, [[750, 300]]);
  expect(near(green, [0, 255, 0])).toBe(true);

  await drag(page, [
    [750, 300],
    [700, 350],
    [600, 400],
  ]);
  await expect.poll(async () => (await points())[2]).toEqual([0.5, 0.5, 0.5]);
  // Its ring is taken at its right: a spread of 50 reaches 0.525 of the box's diagonal, one of 20 0.24.
  const [far, close] = [0.525, 0.24].map((share) => 600 + share * 721.1);
  await drag(page, [
    [far, 400],
    [far - 60, 400],
    [close, 400],
  ]);
  await expect.poll(async () => (await points())[2]).toEqual([0.5, 0.5, 0.2]);
  await areaStage(page).focus();
  await page.keyboard.press('Shift+ArrowRight');
  await expect.poll(async () => (await points())[2][0]).toBeGreaterThan(0.51);
  await page.keyboard.press('Delete');
  await expect.poll(async () => (await points()).length).toBe(2);
  expect((await apart(page)).differ).toBeLessThan(2000);
});

test('a mesh made of a shape is bent and colored by its points, and pressed for more', async ({
  page,
}) => {
  await withBox(page, { fillStyle: 'solid' });
  await column(page).locator('[data-feature="create-gradient-mesh"]').click();
  await column(page)
    .getByRole('spinbutton', { name: 'Points across' })
    .fill('3');
  await page.keyboard.press('Tab');
  await column(page).getByRole('spinbutton', { name: 'Points down' }).fill('3');
  await page.keyboard.press('Tab');
  await column(page).getByRole('button', { name: 'Even', exact: true }).click();
  await column(page).getByRole('button', { name: 'Apply' }).click();
  const mesh = page.locator('[data-gradient-mesh]');
  await expect(mesh).toHaveAttribute('data-gradient-mesh', '3x3');
  await press(page, [600, 400]);
  await column(page)
    .getByRole('button', { name: /^Color 5: / })
    .click();
  await picker(page).getByRole('textbox', { name: 'HEX' }).fill('#ffffff');
  await page.keyboard.press('Escape');
  await settle(page);
  expect(near((await at(page, [[600, 400]]))[0], [255, 255, 255])).toBe(true);
  await drag(page, [
    [600, 400],
    [650, 350],
    [700, 300],
  ]);
  await settle(page);
  expect(near((await at(page, [[700, 300]]))[0], [255, 255, 255], 10)).toBe(
    true,
  );
  await press(page, [400, 500]);
  await expect(mesh).toHaveAttribute('data-gradient-mesh', '4x4');
});
