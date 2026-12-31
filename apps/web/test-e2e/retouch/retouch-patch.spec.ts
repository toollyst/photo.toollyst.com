import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures';
import { onScreen, pull, type XY } from '../selection/area-draw';
import { apart, keepPicture } from '../selection/area-work';
import { edgeThere, selectArea } from '../selection/selection';
import {
  drawn,
  openWall,
  retouched,
  retouchStage,
  SPOTS,
  setLine,
  shownAt,
  stroke,
  takeRetouch,
  WALL,
} from './retouch';

/*
 * The patch tool (docs/build/items/S-30.md): what is gone round is dragged
 * to where it looks right, and is covered from there; moved, made larger
 * and smaller after.
 */

const [SX, SY] = SPOTS[0];
const round = (x: number, y: number, r: number): XY[] =>
  [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [
    x + r * Math.cos((i * Math.PI) / 4),
    y + r * Math.sin((i * Math.PI) / 4),
  ]);

async function goRound(page: Page, points: XY[], key?: 'Shift' | 'Alt') {
  if (key) await page.keyboard.down(key);
  await pull(
    page,
    await Promise.all(points.map((point) => onScreen(page, WALL, point))),
  );
  if (key) await page.keyboard.up(key);
}

const patches = async (page: Page) =>
  (await retouched(page)).filter(({ kind }) => kind === 'patch');
const edge = (page: Page) => page.locator('[data-patch-edge]');

test('goes round a spot and drags it to a clean place, moved and made larger after, each an undo', async ({
  page,
}) => {
  await openWall(page);
  await keepPicture(page, 'before');
  await takeRetouch(page, 'patch');
  await goRound(page, round(SX, SY, 20));
  await expect(edge(page)).toBeVisible();
  expect(await patches(page)).toEqual([]);

  // Under the hand it shows what it will be covered with.
  const [from, to] = await Promise.all([
    onScreen(page, WALL, [SX + 5, SY]),
    onScreen(page, WALL, [SX + 65, SY + 40]),
  ]);
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move(...to, { steps: 5 });
  await expect(page.locator('[data-stroke-live="copy"]')).toHaveCount(1);
  const [seen] = await shownAt(page, WALL, [[SX, SY]]);
  expect(Math.min(...seen)).toBeGreaterThan(60);
  await page.mouse.up();
  await expect.poll(async () => (await patches(page)).length).toBe(1);
  await drawn(page);
  const [after] = await shownAt(page, WALL, [[SX, SY]]);
  expect(Math.min(...after)).toBeGreaterThan(60);
  await keepPicture(page, 'patched');
  expect(
    await apart(page, 'before', 'patched', [
      SX - 32,
      SY - 32,
      SX + 32,
      SY + 32,
    ]),
  ).toMatchObject({ outside: 0 });

  // Its mark moves where it is taken from.
  const by = async () => {
    const [{ values }] = await patches(page);
    return [Number(values.byX), Number(values.byY)];
  };
  const first = await by();
  const mark = await page.locator('[data-patch-source]').boundingBox();
  if (!mark) throw new Error('no mark');
  await page.mouse.move(mark.x + 6, mark.y + 6);
  await page.mouse.down();
  await page.mouse.move(mark.x + 40, mark.y + 6, { steps: 4 });
  await page.mouse.up();
  await expect.poll(async () => (await by())[0]).toBeGreaterThan(first[0] + 3);
  await page.keyboard.press('ArrowLeft');
  const nudged = await by();
  expect(nudged[0]).toBeCloseTo((await by())[0], 6);

  // Larger with ⇧, less of it with ⌥; X rubs it out.
  await drawn(page);
  const size = async () =>
    JSON.stringify((await patches(page))[0]?.values.maskSelection).length;
  const small = await size();
  await goRound(page, round(SX + 22, SY, 14), 'Shift');
  await expect.poll(size).toBeGreaterThan(small);
  const larger = await size();
  await goRound(page, round(SX + 30, SY, 10), 'Alt');
  await expect.poll(size).toBeGreaterThan(larger);
  await drawn(page);
  for (let i = 0; i < 4; i++) await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(async () => (await patches(page)).length).toBe(1);
  expect(await by()).toEqual(first);
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(async () => (await patches(page)).length).toBe(0);
});

test('dragged before what was gone round is told, it is that all the same, not the one before it', async ({
  page,
}) => {
  await openWall(page);
  await takeRetouch(page, 'patch');
  await goRound(page, round(SX + 200, SY + 200, 30));
  await expect(edge(page)).toBeVisible();
  const at = (points: readonly XY[]) =>
    Promise.all(points.map((point) => onScreen(page, WALL, point)));
  const ways = [
    await at([...round(SX, SY, 20), [SX + 20, SY]]),
    await at([
      [SX + 5, SY],
      [SX + 35, SY + 20],
      [SX + 65, SY + 40],
    ]),
  ];
  // Faster than any worker answers: with no more between the two than what was asked for being drawn.
  await retouchStage(page).evaluate(async (stage, ways) => {
    const own = Element.prototype.setPointerCapture;
    Element.prototype.setPointerCapture = () => {};
    for (const way of ways) {
      way.forEach(([clientX, clientY], i) => {
        const init = {
          bubbles: true,
          cancelable: true,
          pointerId: 7,
          pointerType: 'mouse',
          isPrimary: true,
          button: 0,
          buttons: 1,
          clientX,
          clientY,
        };
        const send = (type: string) =>
          stage.dispatchEvent(new PointerEvent(type, init));
        send(i ? 'pointermove' : 'pointerdown');
        if (i === way.length - 1) send('pointerup');
      });
      for (let i = 0; i < 20; i++) await Promise.resolve();
    }
    Element.prototype.setPointerCapture = own;
  }, ways);
  await expect.poll(async () => (await patches(page)).length).toBe(1);
  await drawn(page);
  const [after] = await shownAt(page, WALL, [[SX, SY]]);
  expect(Math.min(...after)).toBeGreaterThan(60);
  const [{ values }] = await patches(page);
  expect(Number(values.byX)).toBeCloseTo((60 / WALL[1]) * 100, 0);
});

test('what is selected is where it starts, whole with its margin, and stays selected; X rubs a patch out', async ({
  page,
}) => {
  await openWall(page);
  await selectArea(page, {
    kind: 'rect',
    xy: [(SX - 16) / WALL[0], (SY - 16) / WALL[1], 32 / WALL[0], 32 / WALL[1]],
  });
  await keepPicture(page, 'before');
  await takeRetouch(page, 'patch');
  await expect(edge(page)).toBeVisible();
  await stroke(page, WALL, [
    [SX, SY],
    [SX + 70, SY + 30],
  ]);
  await expect.poll(async () => (await patches(page)).length).toBe(1);
  await drawn(page);
  await keepPicture(page, 'patched');
  const changed = await apart(page, 'before', 'patched');
  // Past the selection by the margin: 1.2 % of 600 is 7 pixels.
  expect(changed.box?.[0]).toBeLessThan(SX - 18);
  expect(changed.box?.[2]).toBeGreaterThan(SX + 18);
  await edgeThere(page);

  await page.keyboard.press('x');
  await setLine(page, 'Brush size', 120);
  await stroke(page, WALL, [
    [SX, SY],
    [SX + 2, SY],
  ]);
  await expect.poll(async () => (await patches(page)).length).toBe(0);
});
