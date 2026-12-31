import type { Page } from '@playwright/test';
import { addLayer, start } from '../engine/agent';
import { expect, test, ui } from '../fixtures';
import { undos } from '../masks/mask';
import { pickStep } from '../screens/column';
import type { XY } from '../selection/area-draw';
import { blank } from '../selection/area-draw';
import {
  boxThere,
  circleThere,
  dragOn,
  kinds,
  lineThere,
  textValues,
  WORDS,
} from './text-layout';
import {
  at,
  drawn,
  field,
  press,
  redIn,
  SIZE,
  said,
  texts,
  textThere,
  undo,
} from './typing';

/*
 * Where a text's letters go, by hand (docs/build/items/S-61.md): on a line,
 * in a shape, through boxes and columns, around a layer.
 */

test.beforeEach(async ({ page }) => {
  await start(page);
  await blank(page, ...SIZE);
  await expect(ui(page).stage).toBeVisible();
});

const chip = (page: Page, name: string) =>
  ui(page).column.getByRole('button', { name, exact: true });
const left = (page: Page) => page.locator('[data-text-left]');
const startKnob = (page: Page) => page.locator('[data-text-start]');
/** A list the text has, empty when it has none. */
const listed = async (page: Page, key: string) =>
  ((await textValues(page))[key] as unknown[] | undefined) ?? [];
const overset = (page: Page) =>
  page.locator('[data-text-overset]').getAttribute('data-text-overset');
const box = (page: Page, name: string) =>
  page.getByRole('button', { name: `Text box ${name}. Arrow keys` });

/** Red words in one line, that a line below may be pressed for. */
const redWords = (page: Page, text = 'Along it goes') =>
  textThere(page, {
    text,
    color: '#ff0000',
    fit: 'wrap',
    size: 7,
    placement: { x: 0.1, y: 0.05, width: 0.6, height: 0.2, rotation: 0 },
  });
test('a text goes on a line where it is pressed, the line stays, and one Undo takes it off', async ({
  page,
}) => {
  await lineThere(page);
  await redWords(page);
  const before = await undos(page);
  await chip(page, 'On a line').click();
  await press(page, [360, 402]);
  await expect.poll(() => listed(page, 'path')).toHaveLength(1);
  expect(await kinds(page)).toEqual(['path', 'text']);
  // From 0.1 to 0.9 of the canvas, pressed at 0.3.
  expect((await textValues(page)).pathStart).toBeCloseTo(25, 0);
  expect((await textValues(page)).pathFlip).toBe(false);
  await drawn(page);
  const red = await redIn(page);
  expect(red.left).toBeGreaterThan(355);
  expect(red.left).toBeLessThan(370);
  expect(red.y).toBeLessThan(400);
  // Its letters stand on it: only the tail of the g is under it.
  expect(red.bottom).toBeLessThan(420);
  expect(await undos(page)).toBe(before + 1);
  await undo(page);
  await expect.poll(() => listed(page, 'path')).toHaveLength(0);
});

test('on a line drawn right to left a text reads left to right all the same', async ({
  page,
}) => {
  await lineThere(page, true);
  await redWords(page);
  await chip(page, 'On a line').click();
  await press(page, [360, 398]);
  await expect.poll(async () => (await textValues(page)).pathFlip).toBe(true);
  await drawn(page);
  const red = await redIn(page);
  expect(red.left).toBeGreaterThan(355);
  expect(red.y).toBeLessThan(400);
});

test('the shape is used up when it isn’t kept, and stays when locked', async ({
  page,
}) => {
  await lineThere(page);
  await redWords(page);
  await chip(page, 'On a line').click();
  await ui(page).column.getByRole('switch', { name: 'Keep the shape' }).click();
  await press(page, [360, 402]);
  await expect.poll(() => kinds(page)).toEqual(['text']);
});

test('the start is dragged along the line, never turns the text over, and is one Undo', async ({
  page,
}) => {
  await lineThere(page);
  await redWords(page);
  await chip(page, 'On a line').click();
  await press(page, [130, 402]);
  await drawn(page);
  const before = await undos(page);
  // Down past the line and back up over it, far to the right.
  const knob = await startKnob(page).boundingBox();
  if (!knob) throw new Error('no start');
  await page.mouse.move(knob.x + knob.width / 2, knob.y + knob.height / 2);
  await page.mouse.down();
  for (const to of [
    [300, 520],
    [420, 260],
    [600, 500],
  ] as XY[]) {
    await page.mouse.move(...(await at(page, to)), { steps: 3 });
  }
  await page.mouse.up();
  const values = await textValues(page);
  expect(values.pathStart).toBeCloseTo(50, 0);
  expect(values.pathFlip).toBe(false);
  expect(await undos(page)).toBe(before + 1);
  // And by the keyboard, all of it one Undo more.
  await startKnob(page).focus();
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Shift+ArrowLeft');
  await expect
    .poll(async () => (await textValues(page)).pathStart)
    .toBeCloseTo(39, 0);
  expect(await undos(page)).toBe(before + 2);
});

test('the other side keeps the same part of the line, and none of the letters is lost', async ({
  page,
}) => {
  await lineThere(page);
  await redWords(page);
  await chip(page, 'On a line').click();
  await press(page, [360, 402]);
  await drawn(page);
  const above = await redIn(page);
  await chip(page, 'Other side').click();
  await drawn(page);
  const under = await redIn(page);
  expect(under.y).toBeGreaterThan(400);
  expect(Math.abs(under.left - above.left)).toBeLessThan(12);
  expect(Math.abs(under.right - above.right)).toBeLessThan(12);
  await expect(left(page)).toHaveCount(0);
  // And back to where it was.
  await chip(page, 'Other side').click();
  await drawn(page);
  const again = await redIn(page);
  expect(Math.abs(again.left - above.left)).toBeLessThan(8);
  expect(again.y).toBeLessThan(400);
});

test('letters past the line are counted, made to fit, and no mark is in the picture', async ({
  page,
}) => {
  await lineThere(page);
  await redWords(page, 'Far more words than the line has any room for at all');
  await chip(page, 'On a line').click();
  await press(page, [130, 402]);
  await expect(left(page)).toBeVisible();
  const count = Number(await overset(page));
  expect(count).toBeGreaterThan(5);
  await expect(left(page)).toHaveText(`+${count}`);
  await drawn(page);
  const { right } = await redIn(page);
  expect(right).toBeLessThan(1100);
  await chip(page, 'Make it fit').click();
  await expect(left(page)).toHaveCount(0);
  await drawn(page);
  const all = await redIn(page);
  // As big as they can be: nearly to the line's end.
  expect(all.right).toBeGreaterThan(1030);
  expect(all.right).toBeLessThan(1100);
});

test('T on a line types along it; off the line the words are in lines again, as big', async ({
  page,
}) => {
  await lineThere(page);
  await page.keyboard.press('t');
  await page.mouse.move(...(await at(page, [360, 402])));
  await expect(page.locator('[data-lit-line]')).toBeAttached();
  await press(page, [360, 402]);
  await expect(field(page)).toBeFocused();
  await page.keyboard.type('Here we go');
  await expect.poll(() => said(page)).toEqual(['Here we go']);
  const on = await textValues(page);
  expect(on.path).toHaveLength(1);
  expect(on.pathStart).toBeCloseTo(25, 0);
  expect(await kinds(page)).toEqual(['path', 'text']);
  await page.keyboard.press('Escape');
  await chip(page, 'Take it off the line').click();
  await expect.poll(() => listed(page, 'path')).toHaveLength(0);
  const off = await textValues(page);
  expect(off.fit).toBe('wrap');
  expect(off.size).toBeCloseTo(Number(on.size), 3);
});

test('the line of a text is changed by its points, and the letters follow', async ({
  page,
}) => {
  await lineThere(page);
  await redWords(page);
  await chip(page, 'On a line').click();
  await press(page, [130, 402]);
  await drawn(page);
  const flat = await redIn(page);
  await chip(page, 'Change the line').click();
  await dragOn(page, [1080, 400], [1080, 700]);
  await drawn(page);
  const bent = await redIn(page);
  expect(bent.bottom).toBeGreaterThan(flat.bottom + 60);
  // The line that stays is another layer.
  const line = (await textValues(page)).path as [{ points: { y: number }[] }];
  expect(line[0].points).toHaveLength(2);
});

test('how letters stand is picked, and what lies off the line set', async ({
  page,
}) => {
  await circleThere(page, { x: 0.25, y: 0.1, width: 0.5, height: 0.75 });
  await redWords(page);
  await chip(page, 'On a line').click();
  // The ring's edge, not its inside.
  await press(page, [600, 78]);
  await expect.poll(() => listed(page, 'path')).toHaveLength(1);
  await chip(page, 'Standing upright').click();
  await expect(chip(page, 'Standing upright')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  expect((await textValues(page)).pathEffect).toBe('stair');
  const off = ui(page).column.getByRole('spinbutton', { name: 'Off the line' });
  await off.fill('40');
  await off.press('Enter');
  await expect
    .poll(async () => (await textValues(page)).baselineShift)
    .toBe(40);
});

test('a text goes in a shape that stays, breaks inside it, and comes out', async ({
  page,
}) => {
  await circleThere(page, { x: 0.3, y: 0.1, width: 0.4, height: 0.8 });
  await textThere(page, {
    text: `${WORDS} ${WORDS}`,
    color: '#ff0000',
    fit: 'wrap',
    size: 6,
    placement: { x: 0, y: 0, width: 0.9, height: 0.2, rotation: 0 },
  });
  await chip(page, 'In a shape').click();
  await press(page, [600, 400]);
  await expect.poll(() => listed(page, 'areaPath')).toHaveLength(1);
  expect(await kinds(page)).toEqual(['shape', 'text']);
  await drawn(page);
  const red = await redIn(page);
  expect(red.left).toBeGreaterThan(355);
  expect(red.right).toBeLessThan(845);
  await chip(page, 'Take it out of the shape').click();
  await expect.poll(() => listed(page, 'areaPath')).toHaveLength(0);
});

test('Tab and Enter put a text in a shape without a mouse', async ({
  page,
}) => {
  await circleThere(page, { x: 0.05, width: 0.3 });
  await circleThere(page, { x: 0.6, width: 0.3 });
  await redWords(page);
  await chip(page, 'In a shape').click();
  await expect(page.getByLabel('Shapes the text can go in')).toBeFocused();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect.poll(() => listed(page, 'areaPath')).toHaveLength(1);
  expect((await textValues(page)).placement).toMatchObject({ x: 0.05 });
});

const LONG = `${WORDS} ${WORDS} ${WORDS}`;
const next = (page: Page) =>
  listed(page, 'frames') as Promise<{ x: number; y: number }[]>;

test('text goes on in boxes drawn, pressed and shaped, each moved and taken by itself', async ({
  page,
}) => {
  await circleThere(page, { x: 0.7, y: 0.5, width: 0.25, height: 0.45 });
  await boxThere(page, {
    text: LONG,
    size: 6,
    placement: { x: 0.02, y: 0.05, width: 0.25, height: 0.4, rotation: 0 },
  });
  // Drawn.
  await chip(page, 'Next text box').click();
  await dragOn(page, [400, 60], [700, 300]);
  await expect.poll(() => next(page)).toHaveLength(1);
  const [drew] = await next(page);
  expect(drew.x).toBeCloseTo(1 / 3, 2);
  expect(drew.y).toBeCloseTo(0.075, 2);
  // Pressed: as big as the last.
  await expect(left(page)).toBeVisible();
  await left(page).click();
  await press(page, [60, 500]);
  await expect.poll(() => next(page)).toHaveLength(2);
  const pressed = (await next(page))[1];
  expect(pressed).toMatchObject({
    width: (drew as unknown as { width: number }).width,
  });
  // On a shape: in it.
  await left(page).click();
  await press(page, [980, 580]);
  await expect.poll(() => next(page)).toHaveLength(3);
  await drawn(page);
  // The second is moved, one Undo, and the first stays where it is.
  await page.mouse.click(...(await at(page, [600, 60 + 200])));
  await expect(box(page, '2')).toBeAttached();
  const before = await undos(page);
  await dragOn(page, [600, 260], [630, 290]);
  const moved = (await next(page))[0];
  expect(moved.x).toBeCloseTo(drew.x + 30 / 1200, 2);
  expect(moved.y).toBeCloseTo(drew.y + 30 / 800, 2);
  expect(await undos(page)).toBe(before + 1);
  expect((await textValues(page)).placement).toMatchObject({ x: 0.02 });
  // And taken away by its key; the text goes on in what is left.
  await page.keyboard.press('Delete');
  await expect.poll(() => next(page)).toHaveLength(2);
  expect(await kinds(page)).toContain('text');
  await chip(page, 'One box again').click();
  await expect.poll(() => next(page)).toHaveLength(0);
});

test('a text that fills its box breaks into columns, as big as it was', async ({
  page,
}) => {
  await textThere(page, {
    text: 'one two\nthree four\nfive six\nseven eight',
    color: '#ff0000',
    placement: { x: 0.1, y: 0.1, width: 0.6, height: 0.5, rotation: 0 },
  });
  await drawn(page);
  const size = ui(page)
    .column.getByRole('spinbutton', { name: 'Size', exact: true })
    .first();
  const px = Number(await size.inputValue());
  await chip(page, '2 columns').click();
  await expect.poll(async () => (await textValues(page)).areaColumns).toBe(2);
  expect((await textValues(page)).fit).toBe('wrap');
  expect(Number(await size.inputValue())).toBeCloseTo(px, -1);
  await expect(chip(page, '2 columns')).toHaveAttribute('aria-pressed', 'true');
  const gutter = ui(page).column.getByRole('spinbutton', {
    name: 'Between columns',
  });
  await gutter.fill('300');
  await gutter.press('Enter');
  await expect.poll(async () => (await textValues(page)).areaGutter).toBe(300);
  await chip(page, 'In the middle').click();
  expect((await textValues(page)).areaAlign).toBe('center');
});

for (const over of [true, false]) {
  test(`text flows around a layer ${over ? 'over' : 'under'} it, at once`, async ({
    page,
  }) => {
    const words = () =>
      textThere(page, {
        text: `${LONG} ${LONG}`,
        color: '#ff0000',
        fit: 'wrap',
        size: 5,
        placement: { x: 0.05, y: 0.05, width: 0.9, height: 0.9, rotation: 0 },
      });
    const hole = () =>
      addLayer(page, 'layer:shape', {
        shape: 'rect',
        fill: '#ffffff',
        placement: { x: 0, y: 0, width: 0.4, height: 1, rotation: 0 },
      });
    if (over) await words();
    const { stepId } = await hole();
    if (!over) await words();
    await pickStep(page, String(stepId));
    const wrap = ui(page).column.getByRole('region', {
      name: 'Text around it',
    });
    await expect(wrap).toBeVisible();
    const before = await undos(page);
    await wrap.getByRole('button', { name: 'Around it' }).click();
    await drawn(page);
    const red = await redIn(page);
    expect(red.left).toBeGreaterThanOrEqual(480);
    expect(await undos(page)).toBe(before + 1);
    // Farther off.
    const gap = wrap.getByRole('spinbutton', { name: 'Room between' });
    await gap.fill('10');
    await gap.press('Enter');
    await drawn(page);
    expect((await redIn(page)).left).toBeGreaterThanOrEqual(red.left + 60);
    await wrap.getByRole('button', { name: 'No', exact: true }).click();
    await drawn(page);
    if (!over) expect((await redIn(page)).left).toBeLessThan(120);
  });
}

test('a page of a magazine is made by hand: a title, three columns round a picture, a line of text round it, the end in another box', async ({
  page,
}) => {
  await circleThere(page, { x: 0.38, y: 0.4, width: 0.24, height: 0.36 });
  const type = async (from: XY, to: XY, words: string) => {
    await ui(page)
      .dock.getByRole('button', { name: 'Text', exact: true })
      .click();
    await expect(page.getByLabel('Type on the photo')).toBeAttached();
    await dragOn(page, from, to);
    await expect(field(page)).toBeFocused();
    await page.keyboard.insertText(words);
    await page.keyboard.press('Escape');
  };
  const size = async (px: number) => {
    const values = ui(page)
      .column.getByRole('spinbutton', { name: 'Size', exact: true })
      .first();
    await values.fill(String(px));
    await values.press('Enter');
  };
  await type([60, 30], [1140, 110], 'All about numbers');
  await size(72);
  await type([60, 140], [1140, 640], Array(8).fill(LONG).join(' '));
  await size(30);
  await chip(page, '3 columns').click();
  await ui(page).layers.getByText('Ellipse').click();
  await ui(page)
    .column.getByRole('region', { name: 'Text around it' })
    .getByRole('button', { name: 'Around it' })
    .click();
  await drawn(page);
  const body = async () => (await texts(page))[1];
  expect((await body()).values.areaColumns).toBe(3);
  // What is left goes on in one more box, under them.
  await ui(page).layers.getByText('Text').first().click();
  await expect(left(page)).toBeVisible();
  const lost = Number(await overset(page));
  expect(lost).toBeGreaterThan(0);
  await left(page).click();
  await dragOn(page, [60, 690], [1140, 770]);
  await expect
    .poll(async () => ((await body()).values.frames as unknown[])?.length)
    .toBe(1);
  // Text along the picture's own edge.
  await ui(page)
    .dock.getByRole('button', { name: 'Text', exact: true })
    .click();
  await page.mouse.move(...(await at(page, [600, 321])));
  await expect(page.locator('[data-lit-line]')).toBeAttached();
  await press(page, [600, 321]);
  await page.keyboard.type('Numbers all round');
  await page.keyboard.press('Escape');
  await expect.poll(() => said(page)).toHaveLength(3);
  await drawn(page);
  if (process.env.SHOW) await page.screenshot({ path: process.env.SHOW });
});
