import type { Page } from '@playwright/test';
import { addLayer, call, start } from '../engine/agent';
import { expect, test, ui } from '../fixtures';
import { THINGS } from '../things';
import { areaStage, onScreen, take, title, undoOn, type XY } from './area-draw';
import {
  aimLine,
  apart,
  type Box,
  doWork,
  idle,
  keepPicture,
  openAgain,
  openKept,
  pixelsOf,
  selectionAgain,
  stepsNow,
  toolsNow,
  work,
  workButton,
} from './area-work';
import { openThings, THINGS_SIZE } from './find';
import { edgeThere, selectArea } from './selection';

/*
 * Filling what is selected, and drawing along its edge
 * (docs/build/items/S-23.md): what is asked for first, in the column; the
 * photo as it is until it is applied; and what it can be changed to after.
 */

const ALL = ['cutout', 'sky', 'depth', 'objects', 'people', 'erase'];
const [W, H] = THINGS_SIZE;
const BALL: Box = [370, 210, 510, 350];
const rectOf = ([left, top, right, bottom]: Box) => ({
  kind: 'rect',
  xy: [left / W, top / H, (right - left) / W, (bottom - top) / H],
});
const undo = (page: Page) => page.keyboard.press('ControlOrMeta+z');
const way = (page: Page, id: string) => page.locator(`[data-fill-way="${id}"]`);
const hex = (page: Page) =>
  ui(page).column.getByRole('textbox', { name: 'Color hex' });
const apply = (page: Page) =>
  page.getByRole('button', { name: 'Apply' }).click();

async function onBall(page: Page) {
  await openThings(page, { items: ALL });
  await take(page, 'm');
  await selectArea(page, rectOf(BALL));
  await edgeThere(page);
}

test('Back leaves the photo and the undo as they were, the tool in hand again', async ({
  page,
}) => {
  await onBall(page);
  for (const id of ['fill', 'stroke'] as const) {
    await doWork(page, id);
    await expect(areaStage(page)).toHaveCount(0);
    await expect(title(page)).toContainText(id === 'fill' ? 'Fill' : 'Stroke');
    if (id === 'fill') {
      for (const each of ['pattern', 'around', 'model', 'color']) {
        await way(page, each).click();
      }
    }
    await hex(page).fill('#ff00ff');
    // Escape in a field is the field's.
    await hex(page).blur();
    if (id === 'fill') {
      await page.getByRole('button', { name: 'Back', exact: true }).click();
    } else await page.keyboard.press('Escape');
    await expect(areaStage(page)).toBeVisible();
    await expect(work(page)).toHaveAttribute('data-area-work', 'row');
    expect(await toolsNow(page)).toEqual([]);
  }
  await expect(undoOn(page)).not.toHaveAccessibleName(/fill|stroke/i);
});

test('while points of an outline wait, all of it is faint, and the points stay', async ({
  page,
}) => {
  await openThings(page, { items: ALL });
  await selectArea(page, rectOf(BALL));
  await edgeThere(page);
  await take(page, 'Shift+l');
  for (const at of [
    [60, 60],
    [200, 60],
    [200, 200],
  ] as XY[]) {
    await page.mouse.click(...(await onScreen(page, THINGS_SIZE, at)));
  }
  const waiting = page.getByRole('button', { name: 'Discard points' });
  await expect(waiting).toBeEnabled();
  for (const id of ['fill', 'erase', 'adjust', 'mask'] as const) {
    await expect(workButton(page, id)).toBeDisabled();
  }
  await workButton(page, 'fill').click({ force: true });
  await expect(waiting).toBeEnabled();
  await expect(areaStage(page)).toBeVisible();
  expect(await toolsNow(page)).toEqual([]);
});

test.describe('kept', () => {
  test.use({ diskProfile: true });

  test('a color, then a pattern, over all there is; changed after on the layer; the way and the color come back the next time', async ({
    page,
  }) => {
    await openKept(page);
    await take(page, 'm');
    await selectArea(page, rectOf(BALL));
    await edgeThere(page);
    await keepPicture(page, 'before');
    await doWork(page, 'fill');
    await way(page, 'color').click();
    await hex(page).fill('#00ff00');
    await apply(page);
    await expect.poll(async () => (await toolsNow(page)).length).toBe(1);
    await idle(page);
    await keepPicture(page, 'color');
    const green = await apart(page, 'before', 'color', BALL);
    expect(green).toMatchObject({ outside: 0, count: 140 * 140 });
    expect((await pixelsOf(page, 'color', [[440, 280]]))[0]).toEqual([
      0, 255, 0, 255,
    ]);
    // The layer it made: its color and how solid it is, in the column.
    await expect(areaStage(page)).toHaveCount(0);
    await expect(work(page)).toHaveCount(0);
    await ui(page)
      .column.getByRole('button', { name: 'Blend', exact: true })
      .click();
    const opacity = ui(page).column.getByRole('spinbutton', {
      name: 'Opacity',
    });
    await opacity.fill('50');
    await opacity.press('Enter');
    // ⌘Z in a field is the field's.
    await opacity.blur();
    await idle(page);
    await keepPicture(page, 'half');
    const [half] = await pixelsOf(page, 'half', [[440, 280]]);
    expect(half[1]).toBeGreaterThan(140);
    expect(half[1]).toBeLessThan(175);
    // Its opacity, then it.
    while ((await toolsNow(page)).length) await undo(page);

    // Opened again: the way and the color used last.
    await selectionAgain(page);
    await doWork(page, 'fill');
    await expect(way(page, 'color')).toHaveAttribute('aria-pressed', 'true');
    await expect(hex(page)).toHaveValue('#00ff00');
    await way(page, 'pattern').click();
    await ui(page).column.getByLabel('Pattern', { exact: true }).selectOption({
      index: 1,
    });
    await apply(page);
    await expect.poll(() => toolsNow(page)).toEqual(['layer:pattern']);
    await idle(page);
    await keepPicture(page, 'pattern');
    const dotted = await apart(page, 'before', 'pattern', BALL);
    expect(dotted.outside).toBe(0);
    expect(dotted.count).toBeGreaterThan(2000);
    const picked = (await stepsNow(page))[0].values?.pattern;

    await openAgain(page);
    await selectArea(page, rectOf(BALL));
    await edgeThere(page);
    await selectionAgain(page);
    await doWork(page, 'fill');
    await expect(way(page, 'pattern')).toHaveAttribute('aria-pressed', 'true');
    expect(picked).toBeTruthy();
    await way(page, 'color').click();
    await expect(hex(page)).toHaveValue('#00ff00');
  });
});

test('a pattern made in this document is one of them', async ({ page }) => {
  await onBall(page);
  const shape = (await addLayer(page, 'layer:shape', {
    shape: 'ellipse',
    fill: '#ff00ff',
    placement: { x: 0.02, y: 0.02, width: 0.05, height: 0.08, rotation: 0 },
  })) as { stepId: string };
  await call(page, 'swatches', {
    photoId: null,
    kind: 'pattern',
    action: 'set',
    id: null,
    name: null,
    swatch: null,
    style: null,
    pattern: null,
    to: { layers: [shape.stepId] },
  });
  await selectionAgain(page);
  await doWork(page, 'fill');
  await way(page, 'pattern').click();
  const list = ui(page).column.getByLabel('Pattern', { exact: true });
  await expect(list.locator('option', { hasText: 'Pattern 1' })).toHaveCount(1);
  await list.selectOption({ label: 'Pattern 1' });
  await idle(page);
  await keepPicture(page, 'before');
  await apply(page);
  await expect
    .poll(async () => (await stepsNow(page)).at(-1)?.values?.fillStyle)
    .toBe('pattern');
  await idle(page);
  await keepPicture(page, 'tiled');
  const tiled = await apart(page, 'before', 'tiled', BALL);
  expect(tiled.outside).toBe(0);
  expect(tiled.count).toBeGreaterThan(1000);
});

test('from around, then by the model: how far past the edge, and what fills it, on the layer after', async ({
  page,
}) => {
  const models = await openThings(page, { items: ALL });
  await take(page, 'm');
  // Tight on the box: its own color is at the edge.
  const tight: Box = [440, 60, 540, 140];
  await selectArea(page, rectOf(tight));
  await edgeThere(page);
  await keepPicture(page, 'before');
  await doWork(page, 'fill');
  await way(page, 'around').click();
  const reach = page
    .locator('[data-margin]')
    .getByRole('spinbutton', { name: 'Reach past the edge' });
  // 1.2 % of 400 px.
  await expect(reach).toHaveValue('5');
  await reach.fill('0');
  await reach.press('Enter');
  await apply(page);
  await expect.poll(() => toolsNow(page)).toEqual(['layer:inpaint']);
  await expect(areaStage(page)).toHaveCount(0);
  await idle(page);
  await keepPicture(page, 'none');
  // None past it: what was not selected is as it was.
  expect(await apart(page, 'before', 'none', tight)).toMatchObject({
    outside: 0,
  });
  await expect(reach).toHaveValue('0');
  await reach.fill('6');
  await reach.press('Enter');
  await idle(page);
  await keepPicture(page, 'six');
  const six = await apart(page, 'before', 'six', [434, 54, 546, 146]);
  expect(six.outside).toBe(0);
  expect(models.runs.erase ?? 0).toBe(0);
  await expect(page.locator('[data-fill-by="texture"]')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.locator('[data-fill-by="model"]').click();
  await expect
    .poll(async () => (await stepsNow(page))[0].values?.fill)
    .toBe('model');
  await idle(page);
  expect(models.runs.erase).toBeGreaterThan(0);
  await keepPicture(page, 'model');
  expect(
    (await pixelsOf(page, 'model', [THINGS.box.at as XY]))[0][0],
  ).toBeGreaterThan(200);
  // Where its texture comes from isn't painted by a hand.
  await expect(ui(page).column.getByText(/^Sampling/)).toHaveCount(0);

  // The model from the form, the next time.
  await undo(page);
  await undo(page);
  await undo(page);
  await expect.poll(() => toolsNow(page)).toEqual([]);
  await selectionAgain(page);
  await doWork(page, 'fill');
  await expect(way(page, 'around')).toHaveAttribute('aria-pressed', 'true');
  await way(page, 'model').click();
  await apply(page);
  await expect
    .poll(async () => (await stepsNow(page))[0]?.values?.fill)
    .toBe('model');
});

test('on a layer’s picture, from around goes over it; a color too goes on top', async ({
  page,
}) => {
  await onBall(page);
  const shape = (await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#00c000',
    placement: { x: 0.5, y: 0.3, width: 0.45, height: 0.65, rotation: 0 },
  })) as { stepId: string };
  await call(page, 'select', {
    photoId: null,
    id: shape.stepId,
    same: null,
  });
  await expect(aimLine(page)).toContainText('Rectangle');
  await doWork(page, 'fill');
  await way(page, 'around').click();
  await expect(
    ui(page).column.getByText(
      'Fills the picture that shows, ‘Rectangle’ with it.',
    ),
  ).toBeVisible();
  await apply(page);
  await expect
    .poll(() => toolsNow(page))
    .toEqual(['layer:shape', 'layer:inpaint']);
});

test('along the edge: inside, over and outside it, as wide as asked', async ({
  page,
}) => {
  await onBall(page);
  await keepPicture(page, 'before');
  const [left, top, right, bottom] = BALL;
  const by = (n: number): Box => [left - n, top - n, right + n, bottom + n];
  for (const [where, out, inner] of [
    ['inside', 0, 8],
    ['center', 4, 4],
    ['outside', 8, 0],
  ] as const) {
    await doWork(page, 'stroke');
    const width = ui(page).column.getByRole('spinbutton', { name: 'Width' });
    await width.fill('8');
    await width.press('Enter');
    await hex(page).fill('#ff00ff');
    await page.locator(`[data-stroke="${where}"]`).click();
    await apply(page);
    await expect.poll(async () => (await toolsNow(page)).length).toBe(1);
    await idle(page);
    await keepPicture(page, where);
    const line = await apart(page, 'before', where, by(out));
    expect(line.outside, where).toBe(0);
    expect(line.box, where).toEqual(by(out));
    // Nothing deeper than it is wide.
    const [middle, edge] = await pixelsOf(page, where, [
      [left + inner + 2, 280],
      [left + inner - 4, 280],
    ]);
    expect(middle, where).not.toEqual([255, 0, 255, 255]);
    expect(edge, where).toEqual([255, 0, 255, 255]);
    await undo(page);
    await expect.poll(() => toolsNow(page)).toEqual([]);
    await selectionAgain(page);
  }
});

test('on a canvas with no photo, a color goes on top; from around says there is nothing to fill from', async ({
  page,
}) => {
  await start(page);
  await call(page, 'new_canvas', {
    width: W,
    height: H,
    background: '#ffffff',
    name: 'canvas',
    pages: null,
    gap: null,
  });
  await expect(ui(page).stage).toBeVisible();
  await selectArea(page, rectOf(BALL));
  await edgeThere(page);
  await doWork(page, 'fill');
  await way(page, 'around').click();
  await expect(
    ui(page).column.getByText('There is no photo here. Select a layer first.'),
  ).toBeVisible();
  await way(page, 'color').click();
  await hex(page).fill('#00ff00');
  await apply(page);
  await expect.poll(async () => (await toolsNow(page)).length).toBe(1);
  await idle(page);
  await keepPicture(page, 'filled');
  expect(
    await pixelsOf(page, 'filled', [
      [440, 280],
      [100, 100],
    ]),
  ).toEqual([
    [0, 255, 0, 255],
    [255, 255, 255, 255],
  ]);
});
