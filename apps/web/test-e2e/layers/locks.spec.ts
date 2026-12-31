import type { Page } from '@playwright/test';
import { takeBrush } from '../brush/brush';
import { CANVAS, shapes, shownOf } from '../canvas/line-up';
import {
  addLayer,
  call,
  colorsAt,
  newCanvas,
  refused,
  start,
} from '../engine/agent';
import { expect, expectNoCutText, settle, test, ui } from '../fixtures';
import { steps } from '../screens/add-sheet';
import { onScreen } from '../selection/area-draw';
import { rows } from './layer-list-drags';

/*
 * What of a layer is locked, layers linked, and the values of several at
 * once, by hand (docs/build/items/S-94.md).
 */

const TWO = [
  { x: 0.1, y: 0.2, width: 0.2, height: 0.2 },
  { x: 0.5, y: 0.2, width: 0.2, height: 0.2 },
];
const SIZE: [number, number] = [CANVAS.width, CANVAS.height];

const select = async (page: Page, id: string) => {
  await call(page, 'select', { photoId: null, id, same: null });
  await settle(page);
};

/** A line of the ⋯ beside what is selected; one behind another line, by both. */
async function press(page: Page, name: string, behind?: string) {
  await ui(page).column.getByRole('button', { name: 'More' }).first().click();
  if (behind) await page.getByRole('menuitem', { name: behind }).hover();
  // Its key, where it has one, is said after it.
  await page
    .getByRole('menuitem', { name: new RegExp(`^${name}( \\S+)?$`) })
    .click();
  await expect(page.getByRole('menu')).toHaveCount(0);
}

/** Drags on the photo from a pixel of it to another. */
async function drag(page: Page, from: [number, number], to: [number, number]) {
  const [x, y] = await onScreen(page, SIZE, from);
  const [x1, y1] = await onScreen(page, SIZE, to);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move((x + x1) / 2, (y + y1) / 2, { steps: 4 });
  await page.mouse.move(x1, y1, { steps: 4 });
  await page.mouse.up();
  await settle(page);
}
async function pick(page: Page, at: [number, number]) {
  const [x, y] = await onScreen(page, SIZE, at);
  await page.mouse.click(x, y);
  await settle(page);
}
const said = (page: Page, text: string) =>
  expect(page.getByText(text).first()).toBeVisible();
const values = async (page: Page, id: string) =>
  (await steps(page)).find(({ stepId }) => stepId === id)?.values ?? {};

test('a layer whose place is locked isn’t moved by a drag, a key or a number, and changes otherwise', async ({
  page,
}) => {
  const [one] = await shapes(page, TWO);
  await select(page, one);
  await press(page, 'Lock the place', 'Lock a part');
  await expect(
    page
      .getByRole('img', { name: 'Locked: its place' })
      .or(page.locator('[data-row-holds="place"]'))
      .first(),
  ).toBeVisible();
  const before = await shownOf(page, one);
  await drag(page, [200, 180], [400, 300]);
  await said(page, 'The place of this layer is locked');
  await page.keyboard.press('Shift+ArrowRight');
  await settle(page);
  expect(await shownOf(page, one)).toEqual(before);
  await call(page, 'set_values', {
    photoId: null,
    stepId: one,
    values: null,
    props: { 'layer.fill': '#00aa00' },
  });
  await settle(page);
  expect((await values(page, one)).fill).toBe('#00aa00');
  // Unlocked, it goes.
  await press(page, 'Unlock the place', 'Lock a part');
  await expect(page.locator('[data-row-holds]')).toHaveCount(0);
  await drag(page, [200, 180], [300, 180]);
  expect((await shownOf(page, one)).left).toBeGreaterThan(before.left + 50);
});

test('what is drawn on a layer stays while that is locked, and all of it when it is locked whole', async ({
  page,
}) => {
  const [one] = await shapes(page, TWO);
  await select(page, one);
  await press(page, 'Lock what is on it', 'Lock a part');
  await ui(page)
    .column.getByRole('button', { name: 'Mint', exact: true })
    .click();
  await said(page, 'What is on this layer is locked');
  expect((await values(page, one)).fill).toBe('#e4572e');
  await drag(page, [200, 180], [300, 180]);
  expect((await shownOf(page, one)).left).toBeGreaterThan(150);
  await press(page, 'Lock');
  const words = JSON.stringify(
    await call(page, 'set_values', {
      photoId: null,
      stepId: one,
      values: null,
      props: { 'layer.opacity': 30 },
    }),
  );
  expect(words).toContain('Locked (all of it)');
  expect((await values(page, one)).opacity ?? 100).toBe(100);
  expect(
    await refused(page, 'layer', {
      photoId: null,
      id: one,
      action: 'lock',
      name: 'color',
      with: null,
    }),
  ).toContain('place, content, clear');
});

test('with its clear parts locked, paint colors only what is painted, and nothing is taken off it', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, ...SIZE, '#3366aa', 'Row');
  await settle(page);
  await takeBrush(page);
  const { column } = ui(page);
  const width = column.getByRole('spinbutton', { name: 'Brush size' });
  await width.fill('120');
  await width.press('Enter');
  const color = (name: string) =>
    column.getByRole('button', { name, exact: true }).first();
  await color('Black').click();
  await drag(page, [300, 300], [600, 300]);
  await page.keyboard.press('v');
  const [paint] = (await steps(page)).filter(
    ({ toolId }) => toolId === 'layer:paint',
  );
  await select(page, String(paint.stepId));
  await press(page, 'Lock the clear parts', 'Lock a part');
  await takeBrush(page);
  await color('White').click();
  await drag(page, [450, 100], [450, 500]);
  await settle(page);
  const [above, inside, beside] = await colorsAt(page, [
    [0.45, 0.25],
    [0.45, 0.5],
    [0.35, 0.5],
  ]);
  expect(above.slice(0, 3)).toEqual([0x33, 0x66, 0xaa]);
  expect(inside.slice(0, 3)).toEqual([255, 255, 255]);
  expect(beside.slice(0, 3)).toEqual([0, 0, 0]);
  await column.getByRole('button', { name: 'Eraser', exact: true }).click();
  await drag(page, [300, 300], [600, 300]);
  await said(page, 'The clear parts of this layer are locked');
  expect((await colorsAt(page, [[0.35, 0.5]]))[0].slice(0, 3)).toEqual([
    0, 0, 0,
  ]);
});

test('linked layers go together, by a drag and by a number, and apart again', async ({
  page,
}) => {
  const [one, two] = await shapes(page, TWO);
  await rows(page).nth(0).getByRole('button').first().click();
  await rows(page)
    .nth(1)
    .getByRole('button')
    .first()
    .click({ modifiers: ['Shift'] });
  await press(page, 'Link layers');
  await expect(page.locator('[data-row-linked]')).toHaveCount(2);
  const order = (await steps(page)).map(({ stepId }) => stepId);
  // Picked alone, on the photo.
  await pick(page, [900, 550]);
  await pick(page, [200, 180]);
  await drag(page, [200, 180], [250, 280]);
  const [a, b] = [await shownOf(page, one), await shownOf(page, two)];
  expect(a.left).toBeCloseTo(150, 0);
  expect(b.left - a.left).toBeCloseTo(400, 0);
  expect(b.top).toBeCloseTo(a.top, 0);
  expect((await steps(page)).map(({ stepId }) => stepId)).toEqual(order);
  await page.keyboard.press('ControlOrMeta+z');
  await settle(page);
  expect((await shownOf(page, two)).left).toBeCloseTo(500, 0);
  await pick(page, [900, 550]);
  await pick(page, [200, 180]);
  await press(page, 'Unlink');
  await expect(page.locator('[data-row-linked]')).toHaveCount(0);
  await drag(page, [200, 180], [250, 180]);
  expect((await shownOf(page, two)).left).toBeCloseTo(500, 0);
});

test('several texts are set at once, one undo, each with its own words and place', async ({
  page,
}) => {
  await shapes(page, []);
  const ids: string[] = [];
  for (const [i, text] of ['First', 'The second'].entries()) {
    const { stepId } = await addLayer(page, 'layer:text', {
      text,
      position: 'free',
      font: 'sans',
      weight: 400 + i * 300,
      placement: {
        x: 0.1,
        y: 0.1 + i * 0.3,
        width: 0.5,
        height: 0.1,
        rotation: 0,
      },
    });
    ids.push(String(stepId));
  }
  await settle(page);
  await rows(page).nth(0).getByRole('button').first().click();
  await rows(page)
    .nth(1)
    .getByRole('button')
    .first()
    .click({ modifiers: ['Shift'] });
  const many = ui(page).column.locator('[data-many-values]');
  await expect(many.locator('[data-mixed]')).toContainText('Weight');
  await expectNoCutText(page, 'the values of several');
  await many.getByRole('button', { name: 'Italic' }).click();
  await settle(page);
  for (const id of ids) expect((await values(page, id)).italic).toBe(true);
  expect((await values(page, ids[0])).text).toBe('First');
  expect((await values(page, ids[1])).text).toBe('The second');
  await page.keyboard.press('ControlOrMeta+z');
  await settle(page);
  for (const id of ids) {
    expect((await values(page, id)).italic ?? false).toBe(false);
  }
});

test('things of several kinds are painted with one color', async ({ page }) => {
  const [shape] = await shapes(page, [TWO[0]]);
  const { stepId } = await addLayer(page, 'layer:text', {
    text: 'Words',
    color: '#111111',
  });
  await settle(page);
  await rows(page).nth(0).getByRole('button').first().click();
  await rows(page)
    .nth(1)
    .getByRole('button')
    .first()
    .click({ modifiers: ['Shift'] });
  const paints = ui(page).column.locator('[data-many-paints]');
  await expect(paints.getByText('Fill · several')).toBeVisible();
  const hex = paints.getByRole('textbox').first();
  await hex.fill('#0a5fff');
  await hex.press('Enter');
  await settle(page);
  expect((await values(page, shape)).fill).toBe('#0a5fff');
  expect((await values(page, String(stepId))).color).toBe('#0a5fff');
  await expect(paints.getByText('Fill · several')).toHaveCount(0);
});

test('a color selected stays selected once the photo under it is made lighter', async ({
  page,
}) => {
  const [one] = await shapes(page, TWO);
  await call(page, 'select_area', {
    photoId: null,
    kind: 'color',
    how: 'replace',
    xy: [0.2, 0.3],
    tolerance: 20,
    contiguous: false,
    layerId: null,
    range: null,
    colors: null,
    strokes: null,
    channel: null,
    people: null,
    mask: null,
  });
  await settle(page);
  // Changed right away, before what it came to is kept.
  await call(page, 'set_values', {
    photoId: null,
    stepId: one,
    values: null,
    props: { 'layer.fill': '#ffffff' },
  });
  await settle(page);
  await call(page, 'selection', {
    photoId: null,
    action: 'fill',
    ids: null,
    amount: null,
    color: '#0000ff',
    refine: null,
  });
  await settle(page);
  const [inside, outside] = await colorsAt(page, [
    [0.2, 0.3],
    [0.9, 0.9],
  ]);
  expect(inside.slice(0, 3)).toEqual([0, 0, 255]);
  expect(outside.slice(0, 3)).toEqual([255, 255, 255]);
});
