import { readFileSync } from 'node:fs';

import {
  call,
  colorsAt,
  decode,
  exported,
  setValues,
  start,
} from '../engine/agent';
import { expect, settle, stubPaper, test, ui } from '../fixtures';
import { undos } from '../masks/mask';
import {
  BARE,
  BL,
  BLUE,
  BR,
  FOUR,
  GREEN,
  kinds,
  line,
  lit,
  marks,
  painted,
  pickColor,
  pour,
  RED,
  rgb,
  share,
  spaces,
  TL,
  TR,
  way,
  withLines,
} from './paint-bucket';
import { drag, editing, paths, penOn, SIZE, spot, undo } from './pen';

/*
 * A drawing of lines painted by hand: its spaces and its lines, the gaps
 * closed, lines that stay as they are drawn (docs/build/items/S-55.md).
 */

test.beforeEach(async ({ page }) => {
  await stubPaper(page);
  await start(page);
  await penOn(page, null);
});

test('a drawing by the pencil is painted to the end and exported, by the screen alone', async ({
  page,
}) => {
  await page.keyboard.press('n');
  // A house: walls that meet at the start, a floor in it, a roof.
  await drag(page, [
    [300, 350],
    [300, 700],
    [900, 700],
    [900, 350],
    [302, 352],
  ]);
  await drag(page, [
    [240, 430],
    [600, 100],
    [960, 430],
  ]);
  await drag(page, [
    [280, 520],
    [920, 520],
  ]);
  await expect.poll(async () => (await kinds(page)).length).toBe(3);
  await page.keyboard.press('Shift+K');
  await expect(spaces(page)).toHaveAttribute('data-bucket', /^[3-9]/);
  const house = [
    { at: [600, 250] as const, color: RED },
    { at: [600, 440] as const, color: BLUE },
    { at: [600, 610] as const, color: GREEN },
  ];
  for (const { at, color } of house) {
    await pickColor(page, color);
    await pour(page, [...at]);
  }
  const at = share(house.map((each) => [...each.at]));
  const colors = house.map(({ color }) => rgb(color));
  await expect.poll(() => colorsAt(page, at)).toEqual(colors);
  expect(await kinds(page)).toEqual(['live-paint']);
  await expect(ui(page).column.locator('[data-keep-lines]')).toHaveCount(0);

  await ui(page).topBar.getByRole('button', { name: 'Export' }).click();
  const panel = page.getByRole('dialog', { name: 'Export' });
  await panel.getByRole('radio', { name: /^PNG/ }).click();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    panel.getByRole('button', { name: 'Save…' }).click(),
  ]);
  const file = readFileSync(await download.path());
  const { pixels } = await decode(
    page,
    { base64: file.toString('base64'), mimeType: 'image/png' },
    at,
  );
  expect(pixels.map((pixel) => pixel.slice(0, 3))).toEqual(colors);
});

test('a press paints a space, a drag all it goes across, each in one undo', async ({
  page,
}) => {
  await withLines(page);
  const before = await undos(page);
  await page.keyboard.press('Shift+K');
  await expect(spaces(page)).toHaveAttribute('data-bucket', '4');
  await pickColor(page, RED);
  // Lit before it is pressed, and nothing outside the lines.
  await page.mouse.move(...(await spot(page, TL)));
  await expect(lit(page)).toBeAttached();
  await page.mouse.move(...(await spot(page, [100, 100])));
  await expect(lit(page)).toHaveCount(0);
  await pour(page, TL);
  await expect
    .poll(() => colorsAt(page, share(FOUR)))
    .toEqual([rgb(RED), BARE, BARE, BARE]);
  // The lines are the paint's own now, as they were drawn.
  expect(await kinds(page)).toEqual(['live-paint']);
  expect(await colorsAt(page, share([[600, 300]]))).toEqual([rgb('#111111')]);
  expect(await undos(page)).toBe(before + 1);

  await pickColor(page, BLUE);
  await drag(page, [TR, BR, BL]);
  await expect
    .poll(() => colorsAt(page, share(FOUR)))
    .toEqual([RED, BLUE, BLUE, BLUE].map(rgb));
  expect(await undos(page)).toBe(before + 2);
  await undo(page);
  await expect.poll(() => marks(page, 'fills')).toBe(1);
  await undo(page);
  expect(await kinds(page)).toEqual(['shape', 'path', 'path']);
});

test('⌥ picks a space’s color up, the second way paints a line between crossings, the third empties', async ({
  page,
}) => {
  await withLines(page);
  await page.keyboard.press('Shift+K');
  await pickColor(page, RED);
  await pour(page, TL);
  await pickColor(page, GREEN);
  await pour(page, TR);
  await expect.poll(() => marks(page, 'fills')).toBe(2);
  await page.keyboard.down('Alt');
  await pour(page, TL);
  await page.keyboard.up('Alt');
  await expect(ui(page).column.locator('[data-color]').first()).toHaveAttribute(
    'data-color',
    RED,
  );
  await pour(page, BR);
  await expect
    .poll(() => colorsAt(page, share(FOUR)))
    .toEqual([rgb(RED), rgb(GREEN), BARE, rgb(RED)]);

  await way(page, 'line').click();
  await pickColor(page, BLUE);
  const width = ui(page).column.getByLabel('Line width').last();
  await width.fill('16');
  await width.press('Enter');
  await pour(page, [600, 300]);
  await expect.poll(() => marks(page, 'edges')).toBe(1);
  // From crossing to crossing: the same line goes on as it was below.
  expect(
    await colorsAt(
      page,
      share([
        [600, 300],
        [605, 300],
        [600, 500],
      ]),
    ),
  ).toEqual([rgb(BLUE), rgb(BLUE), rgb('#111111')]);

  await way(page, 'clear').click();
  await pour(page, TR);
  await expect.poll(() => colorsAt(page, share([TR]))).toEqual([BARE]);
});

test('gaps in the lines are closed where it shows, as wide as chosen', async ({
  page,
}) => {
  // A box drawn in one go that ends 14 px short of where it began.
  await line(page, [
    [400, 200],
    [800, 200],
    [800, 600],
    [400, 600],
    [400, 214],
  ]);
  await call(page, 'select', { photoId: null, id: 'source', same: null });
  await page.keyboard.press('Shift+K');
  const gap = (size: number) =>
    ui(page).column.locator(`[data-gap="${size}"]`).click();
  await expect(spaces(page)).toHaveAttribute('data-bucket', '0');
  await expect(ui(page).column).toContainText('No gap is closed.');
  await gap(2);
  await expect(spaces(page)).toHaveAttribute('data-bucket', '1');
  await expect(page.locator('[data-gaps="1"]')).toBeAttached();
  await expect(ui(page).column).toContainText('One gap is closed');
  await pickColor(page, RED);
  await pour(page, [600, 400]);
  await expect
    .poll(() => colorsAt(page, share([[600, 400]])))
    .toEqual([rgb(RED)]);
  // Changed on the paint there is, in an undo of its own.
  await gap(0);
  await expect.poll(async () => (await painted(page))?.values.gap).toBe(0);
  await expect(spaces(page)).toHaveAttribute('data-bucket', '0');
  await undo(page);
  await expect(spaces(page)).toHaveAttribute('data-bucket', '1');
});

test('lines a pen drew thick and thin stay as they are, the paint right under them', async ({
  page,
}) => {
  await withLines(page, {
    strokeWidth: 3,
    widthProfile: 'lens',
  });
  const edge = share([
    [600, 300],
    [606, 300],
    [600, 170],
    [300, 400],
  ]);
  const was = await colorsAt(page, edge);
  await page.keyboard.press('Shift+K');
  await expect(ui(page).column.locator('[data-keep-lines]')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await pickColor(page, RED);
  await drag(page, [TL, TR, BR, BL]);
  await expect
    .poll(() => colorsAt(page, share(FOUR)))
    .toEqual([RED, RED, RED, RED].map(rgb));
  expect(await kinds(page)).toEqual(['live-paint', 'shape', 'path', 'path']);
  const now = await colorsAt(page, edge);
  // Where a line is drawn it is what it was, beside the crossings too.
  expect([now[0], now[2]]).toEqual([was[0], was[2]]);
  expect(await paths(page)).toHaveLength(2);
});

test('its lines are edited by their points, and every color stays between them', async ({
  page,
}) => {
  await withLines(page);
  await page.keyboard.press('Shift+K');
  await expect(spaces(page)).toHaveAttribute('data-bucket', '4');
  for (const [at, color] of [
    [TL, RED],
    [TR, BLUE],
    [BL, GREEN],
  ] as const) {
    await pickColor(page, color);
    await pour(page, at);
  }
  await expect.poll(() => marks(page, 'fills')).toBe(3);
  await page.keyboard.press('a');
  await expect.poll(editing(page).count).toBe(8);
  // The line down, both its ends to the left, past where the red was put.
  for (const y of [150, 650]) {
    await drag(page, [
      [600, y],
      [300, y],
    ]);
  }
  await expect
    .poll(() =>
      colorsAt(
        page,
        share([
          [250, 300],
          [400, 300],
          [250, 500],
          [400, 500],
        ]),
      ),
    )
    .toEqual([rgb(RED), rgb(BLUE), rgb(GREEN), BARE]);
});

test('by the keyboard, and with nothing to paint it says what it needs', async ({
  page,
}) => {
  await page.keyboard.press('Shift+K');
  await expect(ui(page).column).toContainText('Draw lines first');
  await page.keyboard.press('Escape');
  await withLines(page);
  await page.keyboard.press('Shift+K');
  await pickColor(page, RED);
  await page
    .getByLabel('Paint the spaces between the lines on the photo')
    .focus();
  await page.keyboard.press('Enter');
  for (let i = 0; i < 6; i++) await page.keyboard.press('Shift+ArrowLeft');
  for (let i = 0; i < 4; i++) await page.keyboard.press('Shift+ArrowUp');
  await page.keyboard.press('Enter');
  await expect.poll(() => marks(page, 'fills')).toBe(1);
});

test('the file drawn as vectors is the photo, and painted spaces show no line between them', async ({
  page,
}) => {
  await withLines(page);
  await page.keyboard.press('Shift+K');
  await pickColor(page, RED);
  await drag(page, [TL, TR, BR, BL]);
  await expect.poll(() => marks(page, 'fills')).toBe(4);
  // Its lines hidden, one color through: nothing of the canvas between.
  const { id = '' } = (await painted(page)) ?? {};
  await setValues(page, id, { edgeWidth: 0 });
  await settle(page);
  const between = share([
    [600, 300],
    [599, 300],
    [601, 500],
    [400, 400],
    [400, 399],
    [800, 401],
  ]);
  expect(await colorsAt(page, between)).toEqual(between.map(() => rgb(RED)));
  const svg = await decode(
    page,
    await exported(page, { format: 'svg' }),
    between,
  );
  expect(svg.pixels.map((pixel) => pixel.slice(0, 3))).toEqual(
    between.map(() => rgb(RED)),
  );
  expect(SIZE).toEqual([svg.width, svg.height]);
});
