import { expect, test, ui } from '../fixtures';
import { title, undoOn } from '../selection/area-draw';
import { apart, keepPicture } from '../selection/area-work';
import {
  drawn,
  mostApart,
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
 * The tools that heal, copy, lighten and darken, by hand
 * (docs/build/items/S-30.md).
 */

const kinds = (all: Awaited<ReturnType<typeof retouched>>) =>
  all.map(({ kind, strokes }) => `${kind} ${strokes.length}`);

test('heals spots one after another on one layer, each an undo, each from a place that shows and can be moved', async ({
  page,
}) => {
  await openWall(page);
  await keepPicture(page, 'before');
  await takeRetouch(page, 'heal');
  await setLine(page, 'Brush size', 24);
  for (const spot of SPOTS) {
    await press(page, WALL, spot);
    await page.waitForTimeout(120);
  }
  await drawn(page);
  const [heal, ...more] = await retouched(page);
  expect(more).toEqual([]);
  expect(heal.kind).toBe('heal');
  expect(heal.strokes).toHaveLength(SPOTS.length);
  for (const { from, found } of heal.strokes) {
    expect(from).toBeTruthy();
    expect(found).toBe(1);
  }
  await page.screenshot({ path: 'test-results/heal.png' });
  const colors = await shownAt(page, WALL, SPOTS);
  for (const color of colors) expect(Math.min(...color)).toBeGreaterThan(60);
  await keepPicture(page, 'healed');
  const away = await apart(page, 'before', 'healed', [280, 160, 720, 440]);
  expect(away).toMatchObject({ outside: 0 });

  // Each its own undo.
  await page.keyboard.press('ControlOrMeta+z');
  await drawn(page);
  expect(kinds(await retouched(page))).toEqual(['heal 3']);
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await drawn(page);
  expect(kinds(await retouched(page))).toEqual(['heal 4']);
});

test('shows what is copied in the brush, and paints just that', async ({
  page,
}) => {
  await openWall(page);
  await takeRetouch(page, 'clone');
  await setLine(page, 'Brush size', 60);
  await setLine(page, 'Softness', 0);
  // Nothing to copy yet: nothing is painted, and it says why.
  await press(page, WALL, [300, 200]);
  await expect(page.getByText('Say where to copy from first')).toBeVisible();
  expect(await retouched(page)).toEqual([]);

  await press(page, WALL, [300, 300], { alt: true });
  await page.mouse.move(0, 0);
  const [x, y] = [300, 200];
  // Over the spot, the brush shows the wall there.
  const box = await ui(page).stage.boundingBox();
  if (!box) throw new Error('no stage');
  await page.mouse.move(
    box.x + (x * box.width) / WALL[0],
    box.y + (y * box.height) / WALL[1],
  );
  await expect(page.locator('[data-stroke-live="copy"]')).toHaveCount(1);
  const [peeked] = await shownAt(page, WALL, [[x, y]]);
  expect(Math.min(...peeked)).toBeGreaterThan(60);

  const places: [number, number][] = [
    [300, 200],
    [310, 192],
    [350, 204],
    [380, 210],
  ];
  await stroke(page, WALL, [
    [300, 200],
    [380, 205],
  ]);
  // Off the photo nothing is marked on it, nor shown in the brush.
  await page.mouse.move(2, 2);
  const seen = await shownAt(page, WALL, places);
  await drawn(page);
  const after = await shownAt(page, WALL, places);
  expect(
    mostApart(seen, after),
    JSON.stringify([seen, after]),
  ).toBeLessThanOrEqual(2);
  const [clone] = await retouched(page);
  expect(clone.kind).toBe('clone');
  expect(clone.strokes[0].from?.y).toBeCloseTo(0.5, 1);
});

test('lightens and darkens by turns on one layer, each stroke as strong as it was painted', async ({
  page,
}) => {
  await openWall(page);
  await takeRetouch(page, 'dodge');
  await setLine(page, 'Brush size', 60);
  for (let i = 0; i < 6; i++) {
    if (i % 2) await page.keyboard.down('Alt');
    await stroke(page, WALL, [
      [150 + 40 * i, 480],
      [170 + 40 * i, 500],
    ]);
    if (i % 2) await page.keyboard.up('Alt');
  }
  await page.mouse.move(2, 2);
  const seen = await shownAt(page, WALL, [
    [160, 490],
    [200, 490],
  ]);
  await drawn(page);
  expect(
    mostApart(
      seen,
      await shownAt(page, WALL, [
        [160, 490],
        [200, 490],
      ]),
    ),
  ).toBeLessThanOrEqual(2);
  const [dodge, ...more] = await retouched(page);
  expect(more).toEqual([]);
  expect(dodge.strokes.map(({ tone }) => tone)).toEqual([
    'dodge',
    'burn',
    'dodge',
    'burn',
    'dodge',
    'burn',
  ]);
});

test('takes back what the same tool painted, and nothing another did', async ({
  page,
}) => {
  await openWall(page);
  await keepPicture(page, 'before');
  await takeRetouch(page, 'heal');
  await setLine(page, 'Brush size', 30);
  await press(page, WALL, SPOTS[0]);
  await drawn(page);
  await takeRetouch(page, 'clone');
  await setLine(page, 'Brush size', 30);
  await press(page, WALL, [500, 500], { alt: true });
  await press(page, WALL, SPOTS[1]);
  await drawn(page);
  await keepPicture(page, 'both');
  await takeRetouch(page, 'heal');
  await setLine(page, 'Brush size', 60);
  await page.keyboard.press('x');
  await press(page, WALL, [...SPOTS[1]]);
  await expect(page.getByText('Nothing to take back there')).toBeVisible();
  expect(kinds(await retouched(page))).toEqual(['heal 1', 'clone 1']);
  await press(page, WALL, SPOTS[0]);
  await expect(strokesOver(page)).toHaveCount(0);
  await drawn(page);
  expect(kinds(await retouched(page))).toEqual(['clone 1']);
  await keepPicture(page, 'back');
  const [x, y] = SPOTS[0];
  expect(
    await apart(page, 'both', 'back', [x - 40, y - 40, x + 40, y + 40]),
  ).toMatchObject({ outside: 0 });
  expect(
    await apart(page, 'before', 'back', [
      SPOTS[1][0] - 40,
      SPOTS[1][1] - 40,
      SPOTS[1][0] + 40,
      SPOTS[1][1] + 40,
    ]),
  ).toMatchObject({ outside: 0 });
});

test('moves where a stroke copies from by its mark, the arrows and to the next place, and takes the stroke off', async ({
  page,
}) => {
  await openWall(page);
  await takeRetouch(page, 'heal');
  await setLine(page, 'Brush size', 24);
  await press(page, WALL, SPOTS[0]);
  await drawn(page);
  const from = async () => (await retouched(page))[0]?.strokes[0].from;
  const first = await from();
  const mark = page.locator('[data-stroke-source]');
  await expect(mark).toBeVisible();
  const box = await mark.boundingBox();
  if (!box) throw new Error('no mark');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + 60, box.y + 40, { steps: 5 });
  await page.mouse.up();
  const dragged = await from();
  expect(dragged?.x).toBeGreaterThan((first?.x ?? 0) + 0.03);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Shift+ArrowDown');
  const nudged = await from();
  expect(nudged?.x).toBeCloseTo((dragged?.x ?? 0) + 1 / WALL[0], 4);
  expect(nudged?.y).toBeCloseTo((dragged?.y ?? 0) + 10 / WALL[1], 4);
  await page.keyboard.press('r');
  await expect
    .poll(async () => (await retouched(page))[0]?.strokes[0].found)
    .toBe(1);
  await page.keyboard.press('r');
  await expect
    .poll(async () => (await retouched(page))[0]?.strokes[0].found)
    .toBe(2);
  // Pressed off it, the mark of an earlier one picks it again; dragged, it paints.
  await page.keyboard.press('Backspace');
  await expect.poll(async () => (await retouched(page)).length).toBe(0);
  // The stroke, its mark dragged, the arrows, two other places, taken off.
  for (let i = 0; i < 5; i++) await undoOn(page).click();
  await expect.poll(async () => (await retouched(page)).length).toBe(1);
  await undoOn(page).click();
  await expect.poll(async () => (await retouched(page)).length).toBe(0);
  await expect(title(page)).toContainText('Heal');
  await expect(retouchStage(page)).toBeVisible();
});
