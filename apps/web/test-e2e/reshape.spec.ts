import type { Page } from '@playwright/test';

import { steps } from './add-sheet';
import { onScreen, photoBox, type XY } from './area-draw';
import { expect, test, ui } from './fixtures';
import { undos } from './mask';
import {
  BANDS,
  bentDrawn,
  bentOver,
  isWhite,
  openBands,
  seenAt,
  takeReshape,
} from './reshape';
import { mostApart, press, retouched, shownAt, stroke } from './retouch';

/*
 * Pins and planes by hand (docs/build/items/S-31.md): put, dragged, turned,
 * taken out, and the photo as they leave it.
 */

const layerOf = async (page: Page, kind: string) =>
  (await retouched(page)).find((each) => each.kind === kind);

const pinsOf = async (page: Page) =>
  ((await layerOf(page, 'puppet'))?.values.pins ?? []) as {
    points: number[];
  }[];

/** Drags with the mouse from one place of the photo to another; the hand stays down. */
async function dragTo(page: Page, from: XY, to: XY, { hold = false } = {}) {
  await stroke(page, BANDS, [from, to], { hold, steps: 14 });
}

/** Where the white line is at a height, by its middle; from 300 to 900. */
async function lineAt(page: Page, y: number) {
  const row = Array.from({ length: 150 }, (_, i): XY => [300 + i * 4, y]);
  const on = (await shownAt(page, BANDS, row)).flatMap((color, i) =>
    isWhite(color) ? [row[i][0]] : [],
  );
  return on.length ? on.reduce((sum, x) => sum + x, 0) / on.length : null;
}

test('three pins bend the photo as an elbow, those that hold stay, and each is one undo', async ({
  page,
}) => {
  await openBands(page);
  const place = await photoBox(page);
  await takeReshape(page, 'pins');
  expect(await photoBox(page)).toEqual(place);
  const before = await undos(page);
  for (const at of [
    [600, 100],
    [600, 400],
    [600, 700],
  ] as const)
    await press(page, BANDS, [...at]);
  await expect.poll(async () => (await pinsOf(page)).length).toBe(3);
  expect(await undos(page)).toBe(before + 3);
  await dragTo(page, [600, 400], [720, 400], { hold: true });
  await expect(bentOver(page)).toBeVisible();
  // The line goes with the hand, under it.
  await expect
    .poll(async () => Math.abs(((await lineAt(page, 430)) ?? 0) - 715))
    .toBeLessThan(25);
  await page.waitForTimeout(250);
  const PLACES: XY[] = [
    [400, 300],
    [660, 250],
    [660, 560],
    [820, 480],
  ];
  const held = await shownAt(page, BANDS, PLACES);
  await page.mouse.up();
  await bentDrawn(page);
  expect(
    mostApart(await shownAt(page, BANDS, PLACES), held),
  ).toBeLessThanOrEqual(6);
  const pins = await pinsOf(page);
  for (const [i, n] of [0.5, 0.5, 0.6, 0.5].entries()) {
    expect(pins[1].points[i]).toBeCloseTo(n, 2);
  }
  // Where they hold, the line is where it was.
  await page.mouse.move(5, 300);
  expect(Math.abs(((await lineAt(page, 124)) ?? 0) - 600)).toBeLessThan(12);

  // Keys: moved, turned, taken out.
  const second = page.locator('[data-pin="1"]');
  await second.focus();
  await page.keyboard.press('Shift+ArrowLeft');
  await expect
    .poll(async () => (await pinsOf(page))[1].points[2])
    .toBeLessThan(0.6);
  await page.keyboard.press(']');
  await expect.poll(async () => (await pinsOf(page))[1].points.length).toBe(8);
  await page.keyboard.press('Delete');
  await expect.poll(async () => (await pinsOf(page)).length).toBe(2);
  await bentDrawn(page);
  // With the last gone, so is the layer.
  await ui(page).column.locator('[data-reshape-undo]').click();
  await expect.poll(() => layerOf(page, 'puppet')).toBeUndefined();
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(async () => (await pinsOf(page)).length).toBe(2);
});

test('the ring round a pin turns what is under it, and Escape leaves it as it was', async ({
  page,
}) => {
  await openBands(page);
  await takeReshape(page, 'pins');
  for (const at of [
    [200, 400],
    [1000, 400],
    [600, 400],
  ] as const)
    await press(page, BANDS, [...at]);
  await expect.poll(async () => (await pinsOf(page)).length).toBe(3);
  await bentDrawn(page);
  const knob = page.locator('[data-pin-turn]');
  const box = await knob.boundingBox();
  const middle = await onScreen(page, BANDS, [600, 400]);
  if (!box) throw new Error('no ring');
  const turnTo = async (degrees: number) => {
    const r = 60;
    const a = ((degrees - 90) * Math.PI) / 180;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(
      middle[0] + r * Math.cos(a),
      middle[1] + r * Math.sin(a),
      { steps: 12 },
    );
  };
  await turnTo(90);
  await expect(bentOver(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await page.mouse.up();
  expect((await pinsOf(page))[2].points).toHaveLength(2);
  await turnTo(90);
  await page.mouse.up();
  await expect.poll(async () => (await pinsOf(page))[2].points.length).toBe(8);
  await bentDrawn(page);
  await page.mouse.move(5, 300);
  await page.screenshot({
    path: '/tmp/claude-0/s/322906848813/scratchpad/s31/shots/turned.png',
  });
  // The line lies near level through the pin now, not down through it.
  const column = (x: number) =>
    Array.from({ length: 24 }, (_, i): XY => [x, 352 + i * 4]);
  for (const x of [540, 660]) {
    expect((await shownAt(page, BANDS, column(x))).some(isWhite)).toBe(true);
  }
  expect(
    (
      await shownAt(page, BANDS, [
        [600, 320],
        [600, 480],
      ])
    ).some(isWhite),
  ).toBe(false);
});

test('two walls laid side by side meet, move together at their corner, and stand upright by a press', async ({
  page,
}) => {
  await openBands(page);
  await takeReshape(page, 'planes');
  const { column } = ui(page);
  await dragTo(page, [250, 150], [600, 650]);
  await dragTo(page, [630, 190], [950, 640]);
  const planes = async () => {
    const values = (await layerOf(page, 'perspective-warp'))?.values as {
      planes: { points: number[] }[];
      warped: { points: number[] }[];
    };
    return values ?? { planes: [], warped: [] };
  };
  await expect.poll(async () => (await planes()).planes.length).toBe(2);
  const [left, right] = (await planes()).planes.map(({ points }) => points);
  // The one drawn from the other's corner has its side.
  expect(right.slice(0, 2)).toEqual(left.slice(2, 4));
  expect(right.slice(6, 8)).toEqual(left.slice(4, 6));
  await bentDrawn(page);

  await column.locator('[data-planes-phase="move"]').click();
  const before = await seenAt(page, [
    [600, 300],
    [100, 400],
  ]);
  expect(isWhite(before[0])).toBe(true);
  await dragTo(page, [600, 150], [540, 110], { hold: true });
  await expect(bentOver(page)).toBeVisible();
  await page.waitForTimeout(250);
  const PLACES: XY[] = [
    [420, 420],
    [700, 420],
    [560, 520],
    [800, 250],
  ];
  const held = await shownAt(page, BANDS, PLACES);
  await page.mouse.up();
  await bentDrawn(page);
  expect(
    mostApart(await shownAt(page, BANDS, PLACES), held),
  ).toBeLessThanOrEqual(10);
  const [a, b] = (await planes()).warped.map(({ points }) => points);
  expect(b.slice(0, 2)).toEqual(a.slice(2, 4));
  expect(a[2]).toBeCloseTo(540 / 1200, 2);
  await column.locator('[data-planes-straighten="vertical"]').click();
  await expect
    .poll(async () => {
      const [quad] = (await planes()).warped.map(({ points }) => points);
      return Math.abs(quad[2] - quad[4]);
    })
    .toBeLessThan(1e-4);
  await bentDrawn(page);

  // Back to laying them: the photo is as it was, and planes lie on that.
  await column.locator('[data-planes-phase="lay"]').click();
  await expect(bentOver(page)).toBeVisible();
  await expect
    .poll(async () =>
      mostApart(
        await seenAt(page, [
          [600, 300],
          [100, 400],
        ]),
        before,
      ),
    )
    .toBeLessThanOrEqual(6);
  await page.locator('[data-plane-at="1.1"]').focus();
  await page.keyboard.press('Delete');
  await expect.poll(async () => (await planes()).planes.length).toBe(1);
  expect((await steps(page)).length).toBe(2);
});
