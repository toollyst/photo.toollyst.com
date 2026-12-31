import type { Page } from '@playwright/test';

import { addLayer, colorsAt, start } from '../engine/agent';
import { expect, settle, stubPaper, test, ui } from '../fixtures';
import { undos } from '../masks/mask';
import { retouched, setLine } from '../retouch/retouch';
import { share } from './paint-bucket';
import { penOn, spot, undo } from './pen';
import {
  boxAt,
  drawnNow,
  kindTile,
  pick,
  ring,
  solidButton,
  solidOf,
  turnOf,
  withRect,
} from './three-d';

/*
 * A shape or a text made a 3D object, turned and lit by hand, with a layer
 * laid on it (docs/build/items/S-58.md).
 */

async function open(page: Page) {
  await stubPaper(page);
  await start(page);
  await penOn(page, null);
}

const close = (a: readonly number[], b: readonly number[], by = 1) =>
  a.every((each, i) => Math.abs(each - b[i]) <= by);

async function drag(page: Page, from: [number, number], by: [number, number]) {
  const [x, y] = await spot(page, from);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + by[0], y + by[1], { steps: 6 });
  await page.mouse.up();
}

test('a rectangle becomes a box, dragged it turns, one undo each', async ({
  page,
}) => {
  await open(page);
  const id = await withRect(page);
  await solidButton(page).click();
  await expect(ring(page)).toHaveCount(0);
  const before = await undos(page);
  await kindTile(page, 'extrude').click();
  await expect(ring(page)).toBeVisible();
  // A quarter of its shorter side deep, not of the photo's.
  await expect
    .poll(async () => (await solidOf(page, id)).threeDDepth)
    .toBeCloseTo((300 / 4 / 800) * 100, 1);
  expect(await undos(page)).toBe(before + 1);

  // From the front, dragged to the right by half its width: as far as an arc of it.
  await ui(page).column.getByRole('button', { name: 'From the front' }).click();
  await expect.poll(() => turnOf(page, id)).toEqual([0, 0, 0]);
  const turned = await undos(page);
  await drag(page, [600, 400], [60, 0]);
  const [x, y, z] = await turnOf(page, id);
  expect(close([x, z], [0, 0], 0.2)).toBe(true);
  expect(y).toBeGreaterThan(15);
  expect(y).toBeLessThan(40);
  expect(await undos(page)).toBe(turned + 1);
  await undo(page);
  await expect.poll(() => turnOf(page, id)).toEqual([0, 0, 0]);

  // By the ring a quarter round: it spins as it lies, whichever way it is turned.
  const box = await ring(page).boundingBox();
  if (!box) throw new Error('no ring');
  const [cx, cy, r] = [
    box.x + box.width / 2,
    box.y + box.height / 2,
    box.width / 2,
  ];
  await page.mouse.move(cx + r, cy);
  await page.mouse.down();
  await page.mouse.move(cx + r * 0.7, cy + r * 0.7, { steps: 4 });
  await page.mouse.move(cx, cy + r, { steps: 4 });
  await page.mouse.up();
  expect(close(await turnOf(page, id), [0, 0, 90])).toBe(true);

  // By key: the picture a degree at a time, with ⇧ ten; the ring too.
  await page.locator('[data-turn-stage]').focus();
  await page.keyboard.press('Shift+ArrowRight');
  const keyed = await turnOf(page, id);
  expect(close(keyed, [0, 0, 90], 0.5)).toBe(false);
  await ring(page).focus();
  await page.keyboard.press('Shift+ArrowLeft');
  expect(close(await turnOf(page, id), keyed, 0.5)).toBe(false);

  // Flat again, its values kept for the next time.
  await kindTile(page, 'none').click();
  await expect(ring(page)).toHaveCount(0);
  expect((await solidOf(page, id)).threeD ?? 'none').toBe('none');
});

test('the light comes from where the spot is put, and what faces it is lit', async ({
  page,
}) => {
  await open(page);
  const id = await withRect(page, { fill: '#c0c0c0' });
  await solidButton(page).click();
  await kindTile(page, 'inflate').click();
  await ui(page).column.getByRole('button', { name: 'From the front' }).click();
  const ball = page.locator('[data-light-ball]');
  // Clear of the notice over the column's end.
  await ball.evaluate((own) => own.scrollIntoView({ block: 'center' }));
  const box = await ball.boundingBox();
  if (!box) throw new Error('no ball');
  const middle = box.y + box.height / 2;
  const at = (part: number) => box.x + (box.width * (part + 1)) / 2;
  const before = await undos(page);
  await page.mouse.move(at(0), middle);
  await page.mouse.down();
  await page.mouse.move(at(0.9), middle, { steps: 5 });
  await page.mouse.up();
  await expect.poll(() => undos(page)).toBe(before + 1);
  const { threeDLightAngle, threeDLightHeight } = await solidOf(page, id);
  expect(Math.abs(Number(threeDLightAngle) - 90)).toBeLessThan(3);
  expect(Number(threeDLightHeight)).toBeLessThan(32);
  await drawnNow(page);
  const [left, right] = await colorsAt(
    page,
    share([
      [475, 400],
      [725, 400],
    ]),
  );
  expect(right[0]).toBeGreaterThan(left[0] + 60);
  await ball.focus();
  await page.keyboard.press('Shift+ArrowLeft');
  expect(Number((await solidOf(page, id)).threeDLightHeight)).toBeGreaterThan(
    Number(threeDLightHeight),
  );
  await setLine(page, 'Volume', 100);
  expect((await solidOf(page, id)).threeDVolume).toBe(100);
});

test('a text becomes 3D letters in one undo, and is words again after it', async ({
  page,
}) => {
  await open(page);
  const { stepId } = await addLayer(page, 'layer:text', {
    text: 'Hello',
    position: 'free',
    font: 'g:Inter',
  });
  await pick(page, stepId);
  await solidButton(page).click();
  await expect(
    ui(page).column.getByText('its words can’t be changed after', {
      exact: false,
    }),
  ).toBeVisible();
  const before = await undos(page);
  await kindTile(page, 'extrude').click();
  await expect(ring(page)).toBeVisible({ timeout: 20_000 });
  expect((await solidOf(page)).threeD).toBe('extrude');
  expect(await undos(page)).toBe(before + 1);
  await undo(page);
  await expect
    .poll(async () => (await retouched(page)).map(({ kind }) => kind))
    .toContain('text');
});

test('a box wrapped up: a layer on its front, another on its side, each back when it is taken off', async ({
  page,
}) => {
  await open(page);
  const layer = async (fill: string, x: number) =>
    (
      await addLayer(page, 'layer:shape', {
        shape: 'rect',
        fill,
        strokeWidth: 0,
        placement: boxAt(x, 40, 100, 100),
      })
    ).stepId;
  await layer('#ff0000', 40);
  await layer('#0000ff', 200);
  const id = await withRect(page, { placement: boxAt(450, 250, 300, 300) });
  const { column } = ui(page);
  await solidButton(page).click();
  await kindTile(page, 'extrude').click();
  await setLine(page, 'Depth', 30);
  await column.getByRole('button', { name: 'Right corner' }).click();
  const menu = async (place: string, nth: number) => {
    await page.locator(`[data-art-at="${place}"]`).click();
    await page.getByRole('menuitemradio').nth(nth).click();
  };
  const before = await undos(page);
  // The one on top first: the blue, then the red.
  await menu('front', 1);
  await menu('side', 0);
  expect(await undos(page)).toBe(before + 2);
  await setLine(page, 'Side artwork size', 100);
  await drawnNow(page);
  // Seen by its right corner: its front to the left, its right side to the right.
  const seen = await colorsAt(
    page,
    share([
      [520, 440],
      [680, 440],
      // Where they lay on the photo there is only the photo.
      [90, 90],
      [250, 90],
    ]),
  );
  const most = ([r, g, b]: number[]) =>
    r > g + 60 && r > b + 60 ? 'red' : b > r + 60 && b > g + 60 ? 'blue' : '';
  expect(seen.map(most)).toEqual(['red', 'blue', '', '']);

  // The next side round is the one below, unseen from here.
  await column.locator('[data-next-side]').click();
  await expect.poll(async () => (await solidOf(page, id)).threeDSide).toBe(2);
  await drawnNow(page);
  expect(most((await colorsAt(page, share([[680, 440]])))[0])).toBe('');

  await column
    .getByRole('button', { name: 'Take it off: On its front' })
    .click();
  await drawnNow(page);
  const [front, own] = await colorsAt(
    page,
    share([
      [520, 440],
      [90, 90],
    ]),
  );
  expect([most(front), most(own)]).toEqual(['', 'red']);
  await settle(page);
});
