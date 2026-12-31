import type { Page } from '@playwright/test';
import { call } from '../engine/agent';
import { expect, test, ui } from '../fixtures';
import { undos } from '../masks/mask';
import { steps } from '../screens/add-sheet';
import { onScreen, photoBox, type XY } from '../selection/area-draw';
import {
  BANDS,
  bentDrawn,
  bentOver,
  isWhite,
  openBands,
  seenAt,
  takeReshape,
  takeWay,
} from './reshape';
import {
  mostApart,
  press,
  retouched,
  retouchStage,
  setLine,
  shownAt,
  stroke,
} from './retouch';

/*
 * Liquify by hand (docs/build/items/S-31.md): what each brush does as it is
 * seen under the hand, and that the photo is that once it lets go.
 */

/** Places all over what a push from the line to the right bends, but for where the brush's own ring is. */
const PLACES: XY[] = Array.from({ length: 25 }, (_, i) => [
  500 + (i % 5) * 60,
  320 + Math.floor(i / 5) * 40,
]);

const strokesOf = async (page: Page) =>
  (await retouched(page)).flatMap(({ strokes }) => strokes);

/** Pushes the white line to the right at its middle; the hand stays down. */
const pushLine = (page: Page, hold = true) =>
  stroke(
    page,
    BANDS,
    [
      [600, 400],
      [680, 400],
    ],
    { hold, steps: 16 },
  );

test('a push goes with the hand and stays as the hand left it, each one undo on one layer', async ({
  page,
}) => {
  await openBands(page);
  const place = await photoBox(page);
  await takeReshape(page);
  expect(await photoBox(page)).toEqual(place);
  await setLine(page, 'Brush size', 200);
  await setLine(page, 'Strength', 100);
  const before = await seenAt(page, PLACES);
  const undone = await undos(page);
  await pushLine(page);
  // Seen before the hand lets go: the line is where the hand is.
  await expect(bentOver(page)).toBeVisible();
  await expect
    .poll(async () => (await shownAt(page, BANDS, [[676, 412]])).map(isWhite))
    .toEqual([true]);
  await page.waitForTimeout(300);
  const held = await shownAt(page, BANDS, PLACES);
  expect(mostApart(held, before)).toBeGreaterThan(60);
  expect(await steps(page)).toHaveLength(1);
  await page.mouse.up();
  await bentDrawn(page);
  expect(
    mostApart(await shownAt(page, BANDS, PLACES), held),
  ).toBeLessThanOrEqual(6);
  const after = await seenAt(page, PLACES);
  expect((await strokesOf(page)).map(({ size }) => Math.round(size))).toEqual([
    25,
  ]);

  // Another goes on the same layer; Undo takes back that one alone.
  await stroke(page, BANDS, [
    [300, 600],
    [340, 560],
  ]);
  await bentDrawn(page);
  expect(await strokesOf(page)).toHaveLength(2);
  expect((await retouched(page)).map(({ kind }) => kind)).toEqual([
    'liquify',
    'adjust',
  ]);
  expect(await undos(page)).toBe(undone + 2);
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(async () => (await strokesOf(page)).length).toBe(1);
  await bentDrawn(page);
  expect(mostApart(await seenAt(page, PLACES), after)).toBeLessThanOrEqual(1);
  // Escape in the middle of one leaves the photo as it was.
  await pushLine(page);
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await bentDrawn(page);
  expect(await strokesOf(page)).toHaveLength(1);
  expect(mostApart(await seenAt(page, PLACES), after)).toBeLessThanOrEqual(1);
});

test('⌥ and X put back what was pushed, to the pixel once it is rubbed enough', async ({
  page,
}) => {
  await openBands(page);
  await takeReshape(page);
  await setLine(page, 'Brush size', 200);
  await setLine(page, 'Strength', 100);
  const before = await seenAt(page, PLACES);
  await pushLine(page, false);
  await bentDrawn(page);
  await page.keyboard.down('Alt');
  await pushLine(page, false);
  await page.keyboard.up('Alt');
  const modes = async () => (await strokesOf(page)).map(({ mode }) => mode);
  await expect.poll(modes).toEqual(['push', 'restore']);
  // X, and held down where it is: more and more of it goes back.
  await page.keyboard.press('x');
  await setLine(page, 'Brush size', 700);
  for (let i = 0; i < 2; i++) {
    await page.mouse.move(...(await onScreen(page, BANDS, [640, 400])));
    await page.mouse.down();
    await page.waitForTimeout(1500);
    await page.mouse.up();
  }
  await expect.poll(modes).toEqual(['push', 'restore', 'restore', 'restore']);
  await bentDrawn(page);
  expect(mostApart(await seenAt(page, PLACES), before)).toBeLessThanOrEqual(1);
});

test('held down, a swell goes on; ⌥ has it the other way', async ({ page }) => {
  await openBands(page);
  await takeReshape(page);
  await takeWay(page, 'bloat');
  await setLine(page, 'Brush size', 300);
  await setLine(page, 'Strength', 20);
  /** How wide the white line is at the middle, in places 2 px apart. */
  const wide = async () => {
    const row = Array.from({ length: 80 }, (_, i): XY => [520 + i * 2, 400]);
    return (await shownAt(page, BANDS, row)).filter(isWhite).length;
  };
  const first = await wide();
  await page.mouse.move(...(await onScreen(page, BANDS, [600, 400])));
  await page.mouse.down();
  await page.waitForTimeout(400);
  const soon = await wide();
  expect(soon).toBeGreaterThan(first);
  await page.waitForTimeout(700);
  const later = await wide();
  expect(later).toBeGreaterThan(soon);
  await page.mouse.up();
  await bentDrawn(page);
  expect(await wide()).toBeGreaterThanOrEqual(later);
  const large = await wide();
  await page.keyboard.down('Alt');
  await page.mouse.down();
  await page.waitForTimeout(700);
  await page.mouse.up();
  await page.keyboard.up('Alt');
  await bentDrawn(page);
  expect(await wide()).toBeLessThan(large);
});

test('what is frozen is seen, and doesn’t go along; swapped, it is all that does', async ({
  page,
}) => {
  await openBands(page);
  await takeReshape(page);
  await setLine(page, 'Brush size', 200);
  await setLine(page, 'Strength', 100);
  const plain = await shownAt(page, BANDS, [[740, 400]]);
  await takeWay(page, 'freeze');
  await setLine(page, 'Brush size', 120);
  await setLine(page, 'Softness', 1);
  await stroke(page, BANDS, [
    [740, 300],
    [740, 500],
  ]);
  const held = page.locator('canvas[data-held-over]');
  await expect(held).toBeVisible();
  await page.mouse.move(5, 300);
  await expect
    .poll(async () =>
      mostApart(await shownAt(page, BANDS, [[740, 400]]), plain),
    )
    .toBeGreaterThan(30);
  await bentDrawn(page);
  await ui(page).column.locator('[data-frozen="marks"]').click();
  await expect(held).toBeHidden();
  const before = await shownAt(page, BANDS, [
    [740, 400],
    [720, 400],
  ]);
  await takeWay(page, 'push');
  await setLine(page, 'Brush size', 300);
  await stroke(page, BANDS, [
    [600, 400],
    [700, 400],
  ]);
  await bentDrawn(page);
  await page.mouse.move(5, 300);
  expect(
    mostApart(
      await shownAt(page, BANDS, [
        [740, 400],
        [720, 400],
      ]),
      before,
    ),
  ).toBeLessThanOrEqual(1);
  // Swapped: a push over the rest moves nothing.
  await ui(page).column.locator('[data-frozen="invert"]').click();
  await bentDrawn(page);
  const rest = await shownAt(page, BANDS, [[400, 300]]);
  await stroke(page, BANDS, [
    [360, 300],
    [440, 300],
  ]);
  await bentDrawn(page);
  await page.mouse.move(5, 300);
  expect(
    mostApart(await shownAt(page, BANDS, [[400, 300]]), rest),
  ).toBeLessThanOrEqual(1);
  // All let go of, it does again.
  await ui(page).column.locator('[data-frozen="thaw"]').click();
  await bentDrawn(page);
  await stroke(page, BANDS, [
    [360, 300],
    [440, 300],
  ]);
  await bentDrawn(page);
  await page.mouse.move(5, 300);
  expect(
    mostApart(await shownAt(page, BANDS, [[400, 300]]), rest),
  ).toBeGreaterThan(5);
});

test('inside a selection only what is in it moves, under the hand too', async ({
  page,
}) => {
  await openBands(page);
  await page.keyboard.press('m');
  await stroke(page, BANDS, [
    [400, 200],
    [640, 600],
  ]);
  await takeReshape(page);
  await setLine(page, 'Brush size', 300);
  await setLine(page, 'Strength', 100);
  const past: XY[] = [
    [660, 400],
    [690, 380],
    [720, 420],
  ];
  const before = await seenAt(page, past);
  await stroke(
    page,
    BANDS,
    [
      [560, 400],
      [600, 400],
    ],
    { hold: true, steps: 10 },
  );
  await expect(bentOver(page)).toBeVisible();
  await page.waitForTimeout(300);
  const held = await shownAt(page, BANDS, [...PLACES, ...past]);
  expect(mostApart(held.slice(PLACES.length), before)).toBeLessThanOrEqual(1);
  await page.mouse.up();
  await bentDrawn(page);
  const after = await shownAt(page, BANDS, [...PLACES, ...past]);
  // The line round what is selected runs on it, white and black.
  expect(
    after.filter((color, i) => mostApart([color], [held[i]]) > 6).length,
  ).toBeLessThanOrEqual(1);
  const [layer] = await retouched(page);
  expect(layer.values.mask).toBe('area');
  // Outside of it, nothing: and it says so.
  await press(page, BANDS, [900, 100]);
  await stroke(page, BANDS, [
    [900, 100],
    [940, 100],
  ]);
  await expect(page.getByText('Nothing is painted').first()).toBeVisible();
  expect(await strokesOf(page)).toHaveLength(1);
});

test('how much of it is done is a slider that shows at once, and all of it goes back in one undo', async ({
  page,
}) => {
  await openBands(page);
  await takeReshape(page);
  await setLine(page, 'Brush size', 200);
  await setLine(page, 'Strength', 100);
  const before = await seenAt(page, PLACES);
  await pushLine(page, false);
  await bentDrawn(page);
  const full = await seenAt(page, PLACES);
  await setLine(page, 'How much', 0);
  await bentDrawn(page);
  expect(mostApart(await seenAt(page, PLACES), before)).toBeLessThanOrEqual(1);
  await setLine(page, 'How much', 100);
  await bentDrawn(page);
  expect(mostApart(await seenAt(page, PLACES), full)).toBeLessThanOrEqual(1);
  await stroke(page, BANDS, [
    [300, 600],
    [340, 560],
  ]);
  await expect.poll(async () => (await strokesOf(page)).length).toBe(2);
  await ui(page).column.locator('[data-reshape-undo]').click();
  await expect.poll(async () => (await steps(page)).length).toBe(1);
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(async () => (await strokesOf(page)).length).toBe(2);
});

test('zoomed in between two strokes, the second goes on from what is there', async ({
  page,
}) => {
  await openBands(page);
  await takeReshape(page);
  await setLine(page, 'Brush size', 100);
  await setLine(page, 'Strength', 100);
  await pushLine(page, false);
  await bentDrawn(page);
  await page.keyboard.press('ControlOrMeta+=');
  await page.keyboard.press('ControlOrMeta+=');
  await expect(retouchStage(page)).toBeVisible();
  await page.waitForTimeout(200);
  const near: XY[] = PLACES.filter(([, y]) => y > 340 && y < 460);
  await stroke(
    page,
    BANDS,
    [
      [600, 440],
      [640, 440],
    ],
    { hold: true, steps: 10 },
  );
  await expect(bentOver(page)).toBeVisible();
  await page.waitForTimeout(300);
  const held = await shownAt(page, BANDS, near);
  await page.mouse.up();
  await bentDrawn(page);
  expect(mostApart(await shownAt(page, BANDS, near), held)).toBeLessThanOrEqual(
    6,
  );
});

test('an agent reads and changes what a hand pushed', async ({ page }) => {
  await openBands(page);
  await takeReshape(page);
  await pushLine(page, false);
  await bentDrawn(page);
  const [{ id }] = await retouched(page);
  const { stepId } = await call(page, 'liquify', {
    photoId: null,
    stepId: null,
    strokes: [
      { mode: 'smooth', size: 20, strength: 50, points: [0.5, 0.5, 0.55, 0.5] },
    ],
  });
  expect(stepId).toBe(id);
  await expect.poll(async () => (await strokesOf(page)).length).toBe(2);
});
