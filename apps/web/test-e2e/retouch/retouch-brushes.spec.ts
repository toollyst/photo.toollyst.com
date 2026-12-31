import type { Page } from '@playwright/test';
import { addLayer, call } from '../engine/agent';
import { expect, openWithPicker, settle, test, ui } from '../fixtures';
import { largeScene } from '../screens/add-sheet';
import { onScreen, title, type XY } from '../selection/area-draw';
import { apart, keepPicture } from '../selection/area-work';
import { openThings, THINGS_SIZE } from '../selection/find';
import { selectArea } from '../selection/selection';
import {
  drawn,
  openWall,
  press,
  retouched,
  retouchStage,
  SPOTS,
  setLine,
  shownAt,
  stroke,
  strokesOver,
  takeRetouch,
  WALL,
} from './retouch';

/*
 * What each retouching brush does beyond its first stroke
 * (docs/build/items/S-30.md): a stamp that goes along or stays, strokes
 * over one another, the marks of earlier ones, what stops the eraser before
 * it starts, and an agent that does the same.
 */

const strokesOf = async (page: Page) =>
  (await retouched(page)).flatMap(({ strokes }) => strokes);
const apartBy = (a: readonly number[], b: readonly number[]) =>
  Math.max(...a.map((n, c) => Math.abs(n - b[c])));

test('the stamp copies from as far each time, or each from the one place; half over half is three quarters', async ({
  page,
}) => {
  await openWall(page);
  await takeRetouch(page, 'clone');
  await setLine(page, 'Brush size', 30);
  await setLine(page, 'Softness', 0);
  await press(page, WALL, [200, 420], { alt: true });
  await press(page, WALL, [200, 520]);
  await press(page, WALL, [260, 520]);
  const fromOf = async () =>
    (await strokesOf(page)).map(({ from }) => [
      Math.round((from?.x ?? 0) * WALL[0]),
      Math.round((from?.y ?? 0) * WALL[1]),
    ]);
  await expect.poll(async () => (await fromOf()).length).toBe(2);
  const [first, second] = await fromOf();
  expect(apartBy(first, [200, 420])).toBeLessThanOrEqual(2);
  expect(apartBy(second, [260, 420])).toBeLessThanOrEqual(2);
  await ui(page).column.locator('[data-source-shows="aligned"]').click();
  for (const x of [320, 380]) await press(page, WALL, [x, 520]);
  await expect.poll(async () => (await fromOf()).length).toBe(4);
  for (const from of (await fromOf()).slice(2)) {
    expect(apartBy(from, [200, 420])).toBeLessThanOrEqual(2);
  }

  // Twice at half over a black spot: half of the wall, then three quarters.
  await setLine(page, 'Strength', 50);
  const [spot] = SPOTS;
  await drawn(page);
  await page.mouse.move(2, 2);
  const [wall] = await shownAt(page, WALL, [[200, 420]]);
  for (const share of [0.5, 0.75]) {
    await press(page, WALL, spot);
    await page.mouse.move(2, 2);
    await drawn(page);
    const [over] = await shownAt(page, WALL, [spot]);
    expect(
      apartBy(
        over,
        wall.map((n) => n * share),
      ),
      `${share}`,
    ).toBeLessThanOrEqual(5);
  }
});

test('another strength changes nothing painted before; under an exposure what is painted shows about as it is drawn', async ({
  page,
}) => {
  await openWall(page);
  await takeRetouch(page, 'dodge');
  await setLine(page, 'Brush size', 60);
  await stroke(page, WALL, [
    [150, 480],
    [200, 500],
  ]);
  await drawn(page);
  await keepPicture(page, 'first');
  await setLine(page, 'Strength', 60);
  await ui(page).column.locator('[data-tone-range="highlights"]').click();
  await stroke(page, WALL, [
    [600, 480],
    [650, 500],
  ]);
  await drawn(page);
  await keepPicture(page, 'second');
  // As soft as it is, it reaches past its width.
  const changed = await apart(page, 'first', 'second', [530, 410, 720, 570]);
  expect(changed.count).toBeGreaterThan(500);
  expect(changed.outside).toBe(0);
  expect((await retouched(page)).map(({ kind }) => kind)).toEqual(['dodge']);

  await addLayer(page, 'layer:adjust', { exposure: 1 });
  await drawn(page);
  await setLine(page, 'Strength', 15);
  await ui(page).column.locator('[data-tone-range="midtones"]').click();
  const places: XY[] = [
    [330, 490],
    [350, 495],
  ];
  await stroke(page, WALL, [
    [320, 480],
    [370, 500],
  ]);
  await page.mouse.move(2, 2);
  const seen = await shownAt(page, WALL, places);
  await drawn(page);
  const after = await shownAt(page, WALL, places);
  for (const [i, color] of seen.entries()) {
    expect(apartBy(color, after[i])).toBeLessThanOrEqual(8);
  }
});

test('the mark of an earlier stroke is picked by a press and painted over by a drag; without marks the last keeps its source', async ({
  page,
}) => {
  await openWall(page);
  await takeRetouch(page, 'heal');
  await setLine(page, 'Brush size', 30);
  for (const spot of SPOTS.slice(0, 2)) await press(page, WALL, spot);
  await drawn(page);
  const source = page.locator('[data-stroke-source]');
  const at = async () => {
    const box = await source.boundingBox();
    return box && [box.x + box.width / 2, box.y + box.height / 2];
  };
  const sourceOf = async (index: number) => {
    const { from } = (await strokesOf(page))[index];
    return onScreen(page, WALL, [
      (from?.x ?? 0) * WALL[0],
      (from?.y ?? 0) * WALL[1],
    ]);
  };
  const isFor = async (index: number) =>
    expect
      .poll(async () => apartBy((await at()) ?? [0, 0], await sourceOf(index)))
      .toBeLessThanOrEqual(2);
  await isFor(1);
  await expect(page.locator('[data-stroke-dot]')).not.toHaveCount(0);
  // Its mark is on its edge, up to the right.
  const [x, y] = SPOTS[0].map((n, i) => n + (i ? -1 : 1) * 15 * Math.SQRT1_2);
  await press(page, WALL, [x, y]);
  await isFor(0);
  expect(await strokesOf(page)).toHaveLength(2);
  await stroke(page, WALL, [
    [x, y],
    [x + 40, y + 10],
  ]);
  await expect.poll(async () => (await strokesOf(page)).length).toBe(3);
  await isFor(2);
  await drawn(page);

  await ui(page).column.locator('[data-source-shows="dots"]').click();
  await expect(page.locator('[data-stroke-dot]')).toHaveCount(0);
  // The marks are away while the mouse is.
  await page.mouse.move(...(await onScreen(page, WALL, [850, 560])));
  await isFor(2);
  await press(page, WALL, SPOTS[1]);
  await expect.poll(async () => (await strokesOf(page)).length).toBe(4);
  await isFor(3);
});

test('a press takes back a small stroke, its mark and where it copies from under it', async ({
  page,
}) => {
  await openWall(page);
  await takeRetouch(page, 'heal');
  await setLine(page, 'Brush size', 18);
  await press(page, WALL, SPOTS[0]);
  await expect.poll(async () => (await strokesOf(page)).length).toBe(1);
  await drawn(page);
  const [{ from }] = await strokesOf(page);
  await page.keyboard.press('x');
  // Nothing is there to take back, nor moved.
  await stroke(page, WALL, [
    [(from?.x ?? 0) * WALL[0], (from?.y ?? 0) * WALL[1]],
    [(from?.x ?? 0) * WALL[0] - 20, (from?.y ?? 0) * WALL[1]],
  ]);
  expect((await strokesOf(page))[0].from).toEqual(from);
  await setLine(page, 'Brush size', 30);
  await press(page, WALL, SPOTS[0]);
  await expect.poll(async () => (await retouched(page)).length).toBe(0);
});

test('what was painted inside of a selection is taken back as it was once nothing is selected', async ({
  page,
}) => {
  await openWall(page);
  await keepPicture(page, 'before');
  await selectArea(page, {
    kind: 'rect',
    xy: [250 / 900, 150 / 600, 350 / 900, 250 / 600],
  });
  await takeRetouch(page, 'heal');
  await setLine(page, 'Brush size', 40);
  await press(page, WALL, SPOTS[0]);
  await expect.poll(async () => (await strokesOf(page)).length).toBe(1);
  await drawn(page);
  await page.keyboard.press('ControlOrMeta+d');
  await setLine(page, 'Brush size', 90);
  await page.keyboard.press('x');
  await press(page, WALL, SPOTS[0]);
  await expect.poll(async () => (await retouched(page)).length).toBe(0);
  await expect(strokesOver(page)).toHaveCount(0);
  await drawn(page);
  await keepPicture(page, 'after');
  expect(await apart(page, 'before', 'after')).toMatchObject({ count: 0 });
});

test('with no model on this device it asks before it gets one, and fills from around instead', async ({
  page,
}) => {
  const { runs } = await openThings(page, { items: [] });
  await takeRetouch(page, 'erase');
  await setLine(page, 'Brush size', 40);
  await press(page, THINGS_SIZE, [440, 280]);
  const card = ui(page).column.getByRole('button', {
    name: 'From around',
    exact: true,
  });
  // The way to fill, and the card's own.
  await expect(card).toHaveCount(2, { timeout: 10_000 });
  expect(await retouched(page)).toEqual([]);
  await card.last().click();
  await expect
    .poll(async () => (await retouched(page)).map(({ values }) => values.fill))
    .toEqual(['texture']);
  await drawn(page);
  expect(runs.erase ?? 0).toBe(0);
});

test('more than half of the photo is not erased, and it says why', async ({
  page,
}) => {
  await openThings(page, { items: ['erase'] });
  await takeRetouch(page, 'erase');
  await setLine(page, 'Brush size', 330);
  await stroke(page, THINGS_SIZE, [
    [150, 200],
    [450, 200],
  ]);
  await expect(
    page.getByText('That is more than half of the photo'),
  ).toBeVisible();
  await expect(strokesOver(page)).toHaveCount(0);
  expect(await retouched(page)).toEqual([]);
  await expect(retouchStage(page)).toBeVisible();
  await expect(title(page)).toContainText('Erase');
});

test('an agent’s strokes are the hand’s: the same pixels in the same place, and the hand goes on with them', async ({
  page,
}) => {
  await openThings(page, { items: ['erase'] });
  const undo = async () => {
    await page.keyboard.press('ControlOrMeta+z');
    await expect
      .poll(async () => (await retouched(page)).map((each) => each.kind))
      .toEqual(['adjust']);
    await drawn(page);
  };
  const agent = (kind: string, given: object) =>
    call(page, 'retouch', {
      photoId: null,
      kind,
      strokes: [given],
      box: null,
      by: null,
      stepId: null,
      plane: null,
    });
  await addLayer(page, 'layer:adjust', { exposure: 0.3 });
  await drawn(page);
  await keepPicture(page, 'before');

  await takeRetouch(page, 'clone');
  await setLine(page, 'Brush size', 50);
  await press(page, THINGS_SIZE, [340, 200], { alt: true });
  await stroke(page, THINGS_SIZE, [
    [420, 280],
    [450, 290],
  ]);
  await drawn(page);
  await keepPicture(page, 'hand');
  const [{ strokes, kind }] = await retouched(page);
  const [{ size, points, from }] = strokes;
  await undo();
  await agent(kind, { size, points, from: from && [from.x, from.y] });
  await drawn(page);
  await keepPicture(page, 'agent');
  expect((await apart(page, 'before', 'hand')).count).toBeGreaterThan(500);
  expect(await apart(page, 'hand', 'agent')).toMatchObject({ count: 0 });
  expect((await retouched(page)).map((each) => each.kind)).toEqual([
    'clone',
    'adjust',
  ]);
  // Painted on by hand, it is the same layer, and rubbed off it is gone.
  await press(page, THINGS_SIZE, [440, 240]);
  await expect.poll(async () => (await strokesOf(page)).length).toBe(2);
  await page.keyboard.press('x');
  await setLine(page, 'Brush size', 360);
  await press(page, THINGS_SIZE, [440, 270]);
  await expect
    .poll(async () => (await retouched(page)).map((each) => each.kind))
    .toEqual(['adjust']);
  await drawn(page);
  await keepPicture(page, 'rubbed');
  expect(await apart(page, 'before', 'rubbed')).toMatchObject({ count: 0 });

  await takeRetouch(page, 'erase');
  await setLine(page, 'Brush size', 60);
  await press(page, THINGS_SIZE, [440, 280]);
  await expect
    .poll(async () => (await retouched(page)).map((each) => each.kind))
    .toEqual(['inpaint', 'adjust']);
  await drawn(page);
  await keepPicture(page, 'erased');
  // The pointer's own place, a part of a pixel off the one asked for.
  const { maskSelection } = (await retouched(page))[0].values as {
    maskSelection: { parts: { shape: { strokes: { points: number[] }[] } }[] };
  };
  const [{ points: pressed }] = maskSelection.parts[0].shape.strokes;
  await undo();
  await agent('remove', {
    size: (60 / THINGS_SIZE[1]) * 100,
    points: pressed,
    from: null,
  });
  await drawn(page);
  await keepPicture(page, 'removed');
  expect(await apart(page, 'erased', 'removed')).toMatchObject({ count: 0 });
});

test('the photo’s spots shown on 24 MP hold the window up for no more than 50 ms, turned on or dragged fainter', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await page.goto('/');
  await openWithPicker(page, [await largeScene(page)]);
  await drawn(page);
  await settle(page);
  await takeRetouch(page, 'heal');
  await page.waitForTimeout(1000);
  await page.evaluate(() => {
    const host = window as unknown as { __long: number[] };
    host.__long = [];
    new PerformanceObserver((list) => {
      for (const each of list.getEntries()) host.__long.push(each.duration);
    }).observe({ type: 'longtask' });
  });
  const { column } = ui(page);
  await column.locator('[data-show-spots]').click();
  const view = page.locator('canvas[data-spots="shown"]');
  await expect(view).toBeVisible({ timeout: 20_000 });
  const slider = column
    .locator('[data-value]')
    .filter({ hasText: 'Sensitivity' })
    .getByRole('slider');
  const box = await slider.locator('xpath=../..').boundingBox();
  if (!box) throw new Error('no slider');
  const [left, y] = [box.x + box.width * 0.4, box.y + box.height / 2];
  await page.mouse.move(left, y);
  await page.mouse.down();
  for (let i = 1; i <= 20; i++) {
    await page.mouse.move(left + i * 3, y);
    await page.waitForTimeout(16);
  }
  await page.mouse.up();
  await page.waitForTimeout(300);
  expect(
    await page.evaluate(
      () => (window as unknown as { __long: number[] }).__long,
    ),
  ).toEqual([]);
});
