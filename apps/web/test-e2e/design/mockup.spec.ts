import type { Page } from '@playwright/test';

import { call, colorsAt, near } from '../engine/agent';
import { expect, test, ui } from '../fixtures';
import { undos } from '../masks/mask';
import { onScreen, type XY } from '../selection/area-draw';
import { finding, modelsCard } from '../selection/find';
import {
  drawnNow,
  laidOn,
  mockupButton,
  net,
  ON,
  openToLay,
  option,
  press,
  SIZE,
  stageOf,
} from './mockup';

/*
 * Art laid on something in the photo by hand: its face found by a press, the
 * art slid, turned and made larger on it, the face put right, and taken up
 * again (docs/build/items/N-05.md).
 */

const at = ([x, y]: XY): [number, number] => [x / SIZE[0], y / SIZE[1]];

async function drag(page: Page, from: [number, number], by: XY, up = true) {
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move(from[0] + by[0], from[1] + by[1], { steps: 6 });
  if (up) await page.mouse.up();
}

const middleOf = async (
  page: Page,
  name: string,
): Promise<[number, number]> => {
  const box = await page.locator(`[data-mockup-${name}]`).boundingBox();
  if (!box) throw new Error(`${name} is not there`);
  return [box.x + box.width / 2, box.y + box.height / 2];
};

test('pressed on a can it bends round it, on a dark box it is printed light, one undo each', async ({
  page,
}) => {
  const { art } = await openToLay(page);
  await mockupButton(page).click();
  await expect(stageOf(page)).toHaveAttribute('data-mockup-stage', 'lay');
  const before = await undos(page);
  await press(page, ON.can);
  await drawnNow(page);
  await expect(option(page, 'kind="round"')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  expect(await undos(page)).toBe(before + 1);
  const round = await laidOn(page, art);
  expect(round?.face).toHaveLength(12);
  const { face } = round ?? { face: [] };
  // Its sides, and how far it bends, as the can was drawn: within 3% of its width.
  for (const [i, is] of [
    [0, 80 / 600],
    [1, 110 / 400],
    [2, 240 / 600],
    [5, 310 / 400],
    [9, 126 / 400],
    [11, 328 / 400],
  ])
    expect(Math.abs(face[i] - is), `${i}`).toBeLessThan(0.012);
  // Red on it, darkened by the can; gone from where it was.
  const [there, was] = await colorsAt(page, [at(ON.can), [0.79, 0.08]]);
  expect(near(there, [225, 0, 0], 12)).toBe(true);
  expect(was).toEqual([255, 255, 255]);

  // Pressed on the box, it goes there: flat, lit up on the dark.
  await press(page, ON.box);
  await expect(option(page, 'kind="flat"')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await drawnNow(page);
  expect(await undos(page)).toBe(before + 2);
  const flat = await laidOn(page, art);
  expect(flat?.face).toHaveLength(8);
  await expect(option(page, 'blend="screen"')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  const [lit, can] = await colorsAt(page, [at(ON.box), at(ON.can)]);
  expect(near(lit, [255, 44, 52], 6)).toBe(true);
  expect(near(can, [225, 215, 200], 2)).toBe(true);

  await page.keyboard.press('ControlOrMeta+z');
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(() => laidOn(page, art)).toBeNull();
  // Nothing found is said, and nothing changes.
  await press(page, ON.nothing);
  await expect(
    page.getByText('Nothing to lay it on was found there'),
  ).toBeVisible();
  expect(await undos(page)).toBe(before);
});

test('it slides, grows and turns on the face by its handles and by the keys, one undo a drag', async ({
  page,
}) => {
  const { art } = await openToLay(page);
  await mockupButton(page).click();
  await press(page, ON.box);
  await drawnNow(page);
  const first = await laidOn(page, art);
  const before = await undos(page);
  const now = async () =>
    (await laidOn(page, art)) ?? { u: 0, v: 0, size: 0, turn: 0 };

  await drag(page, await middleOf(page, 'body'), [40, 0]);
  const slid = await now();
  expect(slid.u).toBeGreaterThan((first?.u ?? 1) + 0.05);
  expect(slid.v).toBeCloseTo(first?.v ?? 0, 2);
  expect(await undos(page)).toBe(before + 1);

  await drag(page, await middleOf(page, 'corner="2"'), [16, 16]);
  const grown = await now();
  expect(grown.size).toBeGreaterThan(slid.size * 1.1);
  expect(grown.u).toBeCloseTo(slid.u, 5);

  await drag(page, await middleOf(page, 'turn'), [60, 0]);
  const turned = await now();
  expect(turned.turn).toBeGreaterThan(10);
  expect(await undos(page)).toBe(before + 3);

  // Escape while it is dragged puts it back.
  await drag(page, await middleOf(page, 'body'), [-60, 10], false);
  await page.keyboard.press('Escape');
  await page.mouse.up();
  expect(await now()).toEqual(turned);
  expect(await undos(page)).toBe(before + 3);

  await page.locator('[data-mockup-body]').focus();
  await page.keyboard.press('ArrowLeft');
  await expect.poll(async () => (await now()).u).toBeLessThan(turned.u);
  await page.keyboard.press('Alt+ArrowRight');
  await expect
    .poll(async () => (await now()).size)
    .toBeGreaterThan(turned.size);
  await page.keyboard.press('Shift+[');
  await expect
    .poll(async () => (await now()).turn)
    .toBeCloseTo(turned.turn - 10, 3);
});

test('without its model the corners are placed by hand, the face is any kind, and it comes off as it was', async ({
  page,
}) => {
  const { art } = await openToLay(page, { items: [] });
  await mockupButton(page).click();
  await press(page, ON.box);
  await expect(modelsCard(page)).toBeVisible();
  await expect(net(page)).toHaveCount(0);
  await modelsCard(page)
    .getByRole('button', { name: 'Place the corners by hand' })
    .click();
  await expect(modelsCard(page)).toHaveCount(0);
  await expect(stageOf(page)).toHaveAttribute('data-mockup-stage', 'face');
  await expect(finding(page)).toHaveCount(0);

  const corner = async (i: number) => {
    const { face } = (await laidOn(page, art)) ?? { face: [] };
    return [face[i * 2] * SIZE[0], face[i * 2 + 1] * SIZE[1]];
  };
  // Each of its corners onto one of the box.
  for (const [i, to] of [
    [0, [360, 120]],
    [1, [560, 120]],
    [2, [560, 280]],
    [3, [360, 280]],
  ] as const) {
    const from = await middleOf(page, `point="${i}"`);
    const [x, y] = await onScreen(page, SIZE, [to[0] - 0.5, to[1] - 0.5]);
    await drag(page, from, [x - from[0], y - from[1]]);
    const [left, top] = await corner(i);
    expect(Math.hypot(left - to[0], top - to[1])).toBeLessThan(1);
  }
  await option(page, 'kind="round"').click();
  await expect(page.locator('[data-mockup-point]')).toHaveCount(6);
  await option(page, 'kind="cloth"').click();
  await expect(page.locator('[data-mockup-point]')).toHaveCount(4);
  const folds = ui(page).column.getByRole('group', { name: 'Follows folds' });
  await expect(folds.getByRole('slider')).toHaveAttribute('aria-valuenow', /./);
  await option(page, 'off').click();
  await expect.poll(() => laidOn(page, art)).toBeNull();
  await expect(stageOf(page)).toHaveAttribute('data-mockup-stage', 'lay');
  const [was] = await colorsAt(page, [[0.79, 0.08]]);
  expect(was).toEqual([255, 0, 0]);
});

test('taken up again after a crop its face is where the can is, and more is laid on the same', async ({
  page,
}) => {
  const { art } = await openToLay(page);
  await mockupButton(page).click();
  await press(page, ON.can);
  await drawnNow(page);
  await page.keyboard.press('v');
  await expect(stageOf(page)).toHaveCount(0);
  const before = await laidOn(page, art);
  await call(page, 'add_layer', {
    photoId: null,
    toolId: 'layer:crop',
    values: { area: { x: 0.05, y: 0.1, width: 0.6, height: 0.85 } },
    layerId: null,
  });
  await call(page, 'select', { photoId: null, id: art, same: null });
  await mockupButton(page).click();
  await drawnNow(page);
  const after = await laidOn(page, art);
  expect(after?.u).toBe(before?.u);
  for (const [i, n] of (after?.face ?? []).entries()) {
    const [from, long] = i % 2 ? [0.1, 0.85] : [0.05, 0.6];
    expect(n * long + from).toBeCloseTo(before?.face[i] ?? 0, 3);
  }
  // Another on the same can: no model looks again.
  await page.keyboard.press('v');
  await call(page, 'add_layer', {
    photoId: null,
    toolId: 'layer:text',
    values: { text: 'TEA', position: 'free' },
    layerId: null,
  });
  await mockupButton(page).click();
  const [x, y] = [(ON.can[0] - 30) / 360, (ON.can[1] - 40) / 340];
  await page.mouse.click(
    ...(await onScreen(page, [360, 340], [x * 360, y * 340])),
  );
  await drawnNow(page);
  const { layers } = (await call(
    page,
    'get_photo',
    {
      photoId: null,
      detail: null,
    },
    'ask',
  )) as { layers: unknown[] };
  expect(JSON.stringify(layers).match(/Mockup/g)?.length).toBeGreaterThan(1);
});

test('a locked layer has no button for it', async ({ page }) => {
  const { art } = await openToLay(page);
  await expect(mockupButton(page)).toBeVisible();
  await call(page, 'layer', {
    photoId: null,
    id: art,
    action: 'lock',
    name: null,
  });
  await expect(mockupButton(page)).toHaveCount(0);
});
