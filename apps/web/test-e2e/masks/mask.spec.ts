import type { Page } from '@playwright/test';
import { addLayer, call, colorsAt, photos, start } from '../engine/agent';
import { expect, LONG_NAME, test, ui } from '../fixtures';
import {
  areaStage,
  blank,
  onScreen,
  photoBox,
  type XY,
} from '../selection/area-draw';
import {
  apart,
  doWork,
  keepPicture,
  selectionAgain,
  stepsNow,
} from '../selection/area-work';
import {
  edgeOf,
  edgeThere,
  maskOf,
  selectArea,
  useSelection,
} from '../selection/selection';
import {
  addPart,
  areasDrawn,
  brushShare,
  brushSize,
  documentNow,
  maskInHand,
  overThere,
  partNames,
  parts,
  rested,
  rowMask,
  rowsNow,
  rub,
  shownAt,
  takeMask,
  undos,
  way,
} from './mask';

/*
 * A layer's mask by hand (docs/build/items/S-24.md): where it is seen in the
 * list, what a stroke changes and what it never does, showing and hiding.
 */

const SIZE: XY = [600, 400];
const [W, H] = SIZE;
const at = ([x, y]: XY): XY => [(x + 0.5) / W, (y + 0.5) / H];

/** White over black: what shows of it is its mask, 0–255. */
async function whiteOverBlack(page: Page, values = {}) {
  await start(page);
  await blank(page, W, H, '#000000');
  const added = await addLayer(page, 'layer:fill', {
    color: '#ffffff',
    ...values,
  });
  await rested(page);
  return added as { stepId: string };
}

const undo = (page: Page) => page.keyboard.press('ControlOrMeta+z');

test('hiding starts with all of it there, showing with only what is painted; ⌘Z takes a stroke back', async ({
  page,
}) => {
  await whiteOverBlack(page);
  await expect(rowMask(page, /^Mask of/)).toHaveCount(0);
  const before = await undos(page);
  await takeMask(page);
  await expect(ui(page).column.getByRole('heading', { level: 2 })).toHaveText(
    /^Mask\s*·\s*Color fill$/,
  );
  await expect(way(page, 'hide')).toHaveAttribute('aria-pressed', 'true');
  expect(await undos(page)).toBe(before);
  await brushSize(page, 60);
  await brushShare(page, 'Softness', 0);
  await rub(page, SIZE, [
    [150, 200],
    [250, 200],
  ]);
  await expect(parts(page)).toHaveCount(1);
  await rested(page);
  expect(await undos(page)).toBe(before + 1);
  expect(await shownAt(page, [at([200, 200]), at([200, 300])])).toEqual([
    0, 255,
  ]);
  await expect(rowMask(page, /^Mask of/)).toBeVisible();
  await undo(page);
  await rested(page);
  // The tool is still in hand.
  await expect(maskInHand(page)).toBeVisible();
  await expect(parts(page)).toHaveCount(0);
  await way(page, 'show').click();
  await rub(page, SIZE, [
    [150, 200],
    [250, 200],
  ]);
  await rested(page);
  expect(await shownAt(page, [at([200, 200]), at([200, 300])])).toEqual([
    255, 0,
  ]);
  expect(await partNames(page)).toEqual(['Brush']);
});

test('showing and hiding thirty times over is one part, an undo each; a stroke’s strength is its most', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await whiteOverBlack(page);
  await takeMask(page);
  await brushSize(page, 80);
  await brushShare(page, 'Softness', 0);
  const before = await undos(page);
  for (let i = 0; i < 30; i++) {
    await way(page, i % 2 ? 'show' : 'hide').click();
    await rub(page, SIZE, [
      [200, 200],
      [220 + i, 200],
    ]);
  }
  await expect(parts(page)).toHaveCount(1);
  await expect.poll(() => undos(page)).toBe(before + 30);
  await rested(page);
  // Hidden all of the way and shown so again: as it was.
  expect(await shownAt(page, [at([200, 200])])).toEqual([255]);
  await way(page, 'hide').click();
  await brushShare(page, 'Strength', 50);
  await rub(page, SIZE, [
    [380, 100],
    [420, 100],
    [380, 100],
  ]);
  await rested(page);
  const [once] = await shownAt(page, [at([400, 100])]);
  expect(Math.abs(once - 127.5)).toBeLessThanOrEqual(1);
  await rub(page, SIZE, [
    [380, 100],
    [420, 100],
  ]);
  await rested(page);
  const [twice] = await shownAt(page, [at([400, 100])]);
  expect(Math.abs(twice - 63.75)).toBeLessThanOrEqual(1);
});

test('a stroke on a mask of parts is drawn for the photo, its cover and the list without them all again', async ({
  page,
}) => {
  await start(page);
  await blank(page, W, H, '#808080');
  await addLayer(page, 'layer:adjust', { exposure: 60 });
  await rested(page);
  await takeMask(page);
  await addPart(page, 'linear');
  await addPart(page, 'radial', 'subtract');
  await way(page, 'show').click();
  await brushSize(page, 60);
  const paint = async (y: number) => {
    await rub(page, SIZE, [
      [150, y],
      [250, y],
    ]);
    await rested(page);
    await overThere(page);
  };
  await paint(200);
  const before = await areasDrawn(page);
  await paint(260);
  // Once at the photo's size, once small for the list: the cover has the photo's.
  expect((await areasDrawn(page)) - before).toBe(2);
});

test('a correction selected isn’t painted by a drag on the photo; its mask’s picture pressed, only its mask is', async ({
  page,
}) => {
  await start(page);
  await blank(page, W, H, '#808080');
  await addLayer(page, 'layer:adjust', {
    exposure: 60,
    mask: 'brush',
    maskStrokes: [{ size: 20, points: [0.2, 0.5, 0.4, 0.5] }],
  });
  await rested(page);
  const before = await documentNow(page);
  await rub(page, SIZE, [
    [300, 100],
    [400, 300],
  ]);
  await rested(page);
  expect(await documentNow(page)).toBe(before);

  await rowMask(page, /^Mask of/).click();
  await expect(maskInHand(page)).toBeVisible();
  await expect(areaStage(page)).toBeVisible();
  expect(await documentNow(page)).toBe(before);
  const [still] = await colorsAt(page, [at([450, 300])]);
  await brushSize(page, 60);
  await rub(page, SIZE, [
    [440, 300],
    [460, 300],
  ]);
  await rested(page);
  const [lit, first] = await colorsAt(page, [at([450, 300]), at([180, 200])]);
  expect(lit[0]).toBeGreaterThan(still[0] + 20);
  expect(first[0]).toBeGreaterThan(still[0] + 20);
  expect(await documentNow(page)).not.toBe(before);
});

test('a mask put on, switched off and taken away moves no row and no name, in the narrowest column', async ({
  page,
}) => {
  await start(page);
  await page.evaluate(() =>
    localStorage.setItem('toollyst:column', JSON.stringify({ width: 280 })),
  );
  await start(page);
  await blank(page, W, H, '#808080');
  // A name as long as a person gives it, and those of the app.
  const text = (await addLayer(page, 'layer:text', { text: 'HI' })) as {
    layerId: string;
  };
  await call(page, 'layer', {
    photoId: null,
    id: text.layerId,
    action: 'rename',
    with: null,
    name: LONG_NAME.slice(0, 60),
  });
  await addLayer(page, 'layer:selective-color', {});
  await addLayer(page, 'layer:adjust', { exposure: 40 });
  await rested(page);
  const before = await rowsNow(page);
  const pressRow = rowMask(page, /^Mask of/);
  await takeMask(page);
  await rub(page, SIZE, [
    [150, 200],
    [250, 200],
  ]);
  await rested(page);
  await expect(pressRow).toHaveCount(1);
  expect(await rowsNow(page)).toEqual(before);
  // Its picture is what was painted, and another once more is.
  const picture = () =>
    pressRow
      .locator('canvas')
      .evaluate((canvas) => (canvas as HTMLCanvasElement).toDataURL());
  await expect(pressRow.locator('canvas')).toBeVisible();
  const first = await picture();
  await rub(page, SIZE, [
    [350, 100],
    [350, 300],
  ]);
  await expect.poll(picture).not.toBe(first);
  await pressRow.click({ modifiers: ['Shift'] });
  await expect(pressRow).toHaveAttribute('data-row-mask', 'off');
  await expect(pressRow).toHaveAccessibleName(/, off$/);
  expect(await rowsNow(page)).toEqual(before);
  await pressRow.click({ modifiers: ['Shift'] });
  await expect(pressRow).toHaveAttribute('data-row-mask', 'on');
  await maskInHand(page).locator('[data-mask-remove]').click();
  await expect(pressRow).toHaveCount(0);
  expect(await rowsNow(page)).toEqual(before);
});

test('⌫ takes the part picked and never the layer; another layer or photo ends it, and the photo never moves', async ({
  page,
}) => {
  await whiteOverBlack(page);
  const under = await addLayer(page, 'layer:adjust', { exposure: 30 });
  await rested(page);
  const place = await photoBox(page);
  await takeMask(page);
  await rub(page, SIZE, [
    [150, 200],
    [250, 200],
  ]);
  await expect(parts(page)).toHaveCount(1);
  const steps = async () => JSON.parse(await documentNow(page)).length;
  const count = await steps();
  // None is picked: nothing.
  await page.keyboard.press('Backspace');
  await expect(parts(page)).toHaveCount(1);
  await parts(page).locator('[aria-pressed]').first().click();
  await page.keyboard.press('Backspace');
  await expect(parts(page)).toHaveCount(0);
  await expect(maskInHand(page)).toBeVisible();
  await page.keyboard.press('Backspace');
  expect(await steps()).toBe(count);

  await ui(page)
    .layers.getByRole('button', { name: 'Color fill', exact: true })
    .click();
  await expect(maskInHand(page)).toHaveCount(0);
  await expect(areaStage(page)).toHaveCount(0);
  await call(page, 'select', { photoId: null, id: under.stepId, same: null });
  await takeMask(page);
  // Nor has the photo moved, whatever was taken and picked.
  expect(await photoBox(page)).toEqual(place);
  const mine = (await photos(page))[0].photoId;
  await blank(page, W, H, '#ffffff');
  await expect(maskInHand(page)).toHaveCount(0);
  await call(page, 'show', { what: 'photo', photoId: mine });
  await rested(page);
  await expect(maskInHand(page)).toHaveCount(0);
});

test('with something selected still, its correction’s mask is painted past it; the selection stays, and its line comes back', async ({
  page,
}) => {
  await start(page);
  await blank(page, W, H, '#808080');
  await selectArea(page, { kind: 'rect', xy: [0.1, 0.1, 0.3, 0.8] });
  await edgeThere(page);
  await selectionAgain(page);
  await doWork(page, 'adjust');
  await rested(page);
  const selected = await maskOf(page);
  await call(page, 'set_values', {
    photoId: null,
    stepId: (await stepsNow(page))[0].stepId,
    values: { exposure: 60 },
    props: null,
  });
  await rested(page);
  const [gray] = await colorsAt(page, [at([450, 200])]);
  await rowMask(page, /^Mask of/).click();
  await expect(maskInHand(page)).toBeVisible();
  // Out of the way while the mask is what is changed.
  await expect(edgeOf(page)).not.toHaveAttribute(
    'data-selection-edge',
    /there|coming|near/,
  );
  await brushSize(page, 60);
  await rub(page, SIZE, [
    [440, 200],
    [460, 200],
  ]);
  await rested(page);
  const [lit] = await colorsAt(page, [at([450, 200])]);
  expect(lit[0]).toBeGreaterThan(gray[0] + 20);
  await page.keyboard.press('Escape');
  await expect(maskInHand(page)).toHaveCount(0);
  await edgeThere(page);
  expect((await maskOf(page))?.digest).toBe(selected?.digest);
});

test('the part picked is dragged by its handles, an undo a drag; beside them nothing happens, and Show paints again', async ({
  page,
}) => {
  await whiteOverBlack(page);
  await takeMask(page);
  await rub(page, SIZE, [
    [300, 20],
    [320, 20],
  ]);
  await expect(parts(page)).toHaveCount(1);
  for (const [what, own] of [
    ['linear', '[data-testid="line-handles"]'],
    ['radial', '[aria-label^="Part of the mask"]'],
  ] as const) {
    await addPart(page, what);
    // Picked, its handles on the photo and no other's.
    await expect(way(page, 'show')).toHaveAttribute('aria-pressed', 'false');
    await expect(way(page, 'hide')).toHaveAttribute('aria-pressed', 'false');
    const handles = ui(page).stage.locator(own);
    await expect(handles).toHaveCount(1);
    const now = await documentNow(page);
    const edits = await undos(page);
    // Beside them: nothing.
    await rub(page, SIZE, [
      [560, 20],
      [590, 390],
    ]);
    expect(await documentNow(page)).toBe(now);
    const from = await onScreen(page, SIZE, [300, 200]);
    const to: XY = [from[0] + 40, from[1] + 10];
    await page.mouse.move(...from);
    await page.mouse.down();
    await page.mouse.move(...to, { steps: 5 });
    await page.keyboard.press('Escape');
    await page.mouse.up();
    await expect.poll(() => documentNow(page)).toBe(now);
    await page.mouse.move(...from);
    await page.mouse.down();
    await page.mouse.move(...to, { steps: 5 });
    await page.mouse.up();
    await expect.poll(() => documentNow(page)).not.toBe(now);
    expect(await undos(page)).toBe(edits + 1);
    await undo(page);
    await expect.poll(() => documentNow(page)).toBe(now);
  }
  await way(page, 'show').click();
  const edits = await undos(page);
  await rub(page, SIZE, [
    [560, 20],
    [590, 390],
  ]);
  await expect.poll(() => undos(page)).toBe(edits + 1);
});

test('off, the picture is as without a mask, and on again as it was; a part off is as one taken out', async ({
  page,
}) => {
  await whiteOverBlack(page);
  await keepPicture(page, 'none');
  await takeMask(page);
  await addPart(page, 'linear');
  await addPart(page, 'radial', 'subtract');
  await rested(page);
  await keepPicture(page, 'both');
  expect((await apart(page, 'none', 'both')).count).toBeGreaterThan(1000);
  await maskInHand(page).locator('[data-mask-off]').click();
  await rested(page);
  await keepPicture(page, 'off');
  expect(await apart(page, 'none', 'off')).toMatchObject({ count: 0 });
  await maskInHand(page).locator('[data-mask-off]').click();
  await rested(page);
  await keepPicture(page, 'on');
  expect(await apart(page, 'both', 'on')).toMatchObject({ count: 0 });
  // The gradient off, then taken out: the rest starts from all of it.
  const row = parts(page).filter({ hasText: 'Linear gradient' });
  await row.getByRole('button', { name: 'Turn Linear gradient off' }).click();
  await rested(page);
  await keepPicture(page, 'part off');
  expect(await shownAt(page, [at([10, 390]), at([300, 200])])).toEqual([
    255, 0,
  ]);
  await row.getByRole('button', { name: 'Take Linear gradient out' }).click();
  await rested(page);
  await keepPicture(page, 'part out');
  expect(await apart(page, 'part off', 'part out')).toMatchObject({ count: 0 });
});

test('a soft selection added, and the mask made the selection: the same; added, taken away and overlapped', async ({
  page,
}) => {
  await whiteOverBlack(page);
  await selectArea(page, { kind: 'ellipse', xy: [0.2, 0.2, 0.5, 0.6] });
  await useSelection(page, { action: 'feather', amount: 5 });
  await edgeThere(page);
  const selected = await maskOf(page);
  await takeMask(page);
  await addPart(page, 'selection');
  await rested(page);
  await maskInHand(page).locator('[data-mask-select]').click();
  await expect.poll(async () => (await maskOf(page))?.between).toBeTruthy();
  const back = await maskOf(page);
  expect(back?.box).toEqual(selected?.box);
  expect(back?.digest).toBe(selected?.digest);
  const inside = at([270, 200]);
  await expect
    .poll(() => shownAt(page, [inside, at([20, 20])]))
    .toEqual([255, 0]);
  await addPart(page, 'selection', 'subtract');
  await rested(page);
  expect(await shownAt(page, [inside])).toEqual([0]);
  await undo(page);
  await addPart(page, 'selection', 'intersect');
  await rested(page);
  expect(await shownAt(page, [inside, at([20, 20])])).toEqual([255, 0]);
});
