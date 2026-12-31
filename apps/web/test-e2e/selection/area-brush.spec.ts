import type { Page } from '@playwright/test';
import {
  FRUIT,
  fruitPhoto,
  letGo,
  noteShown,
  overlap,
  rests,
  ring,
  rubOver,
  rubs,
  shownAsTaken,
  sizeField,
  spreads,
  takeBrush,
} from '../brush/brushed';
import { openImage, start } from '../engine/agent';
import { expect, test, ui } from '../fixtures';
import { at100 } from '../masks/refined';
import { onScreen, photoBox, title, undoOn, type XY } from './area-draw';
import { paintedOn } from './find';
import { edgeThere, maskOf, selectArea, selectedNow } from './selection';

/*
 * The brush that selects what it is rubbed over (docs/build/items/S-25.md):
 * what it takes seen under the hand, one stroke after another, on what was
 * selected otherwise, and as it is painted with the spreading off.
 */

const [W, H] = FRUIT;
const share = (size: number) => (100 * size) / Math.min(W, H);

async function openFruit(page: Page) {
  await start(page);
  await openImage(page, fruitPhoto());
  await rests(page);
}

const undo = (page: Page) => page.keyboard.press('ControlOrMeta+z');
const digest = async (page: Page) => {
  await edgeThere(page);
  return (await maskOf(page))?.digest;
};

/** The hand's own places on the photo, 0–1, for an agent to paint the same. */
async function places(page: Page, points: readonly XY[]) {
  const { left, top, width, height } = await photoBox(page);
  const all: number[] = [];
  for (const point of points) {
    const [x, y] = await onScreen(page, FRUIT, point);
    all.push((x - left) / width, (y - top) / height);
  }
  return all;
}

const ON_PEAR: XY[] = [
  [300, 350],
  [420, 280],
];
const ON_PLUM: XY[] = [
  [470, 450],
  [530, 490],
];
const ON_LEMON: XY[] = [
  [860, 280],
  [940, 320],
];

test('a stroke takes the thing, one more adds, ⌥ takes away, each up to the edges and one undo', async ({
  page,
}) => {
  await openFruit(page);
  await takeBrush(page);
  await expect(ring(page)).toHaveText('+');
  await rubOver(page, ON_LEMON);
  await edgeThere(page);
  // Its like far off is not taken with it.
  expect(await overlap(page, ['lemon'])).toBeGreaterThan(0.98);
  await expect(title(page)).toHaveText('Selection');
  const one = await digest(page);

  await rubOver(page, ON_PEAR);
  await rubOver(page, ON_PLUM);
  await edgeThere(page);
  expect(await overlap(page, ['lemon', 'pear'])).toBeGreaterThan(0.97);
  const three = await digest(page);

  await page.keyboard.down('Alt');
  await expect(ring(page)).toHaveText('−');
  await expect(rubs(page, 'take')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.up('Alt');
  await expect(ring(page)).toHaveText('+');
  await rubOver(page, ON_PLUM, { alt: true });
  await edgeThere(page);
  expect(await overlap(page, ['lemon', 'pear'], ['plum'])).toBeGreaterThan(
    0.97,
  );
  // What was painted over last is as it said, to the pixel.
  expect(
    (await maskOf(page, [...ON_PLUM, ...ON_PEAR, ...ON_LEMON]))?.values,
  ).toEqual([0, 0, 255, 255, 255, 255]);

  await undo(page);
  expect(await digest(page)).toBe(three);
  await undo(page);
  await undo(page);
  expect(await digest(page)).toBe(one);
  await undo(page);
  expect(await selectedNow(page)).toBeUndefined();
  await expect(undoOn(page)).toBeDisabled();
});

test('what shows under the hand is what is selected, with the photo in view and at 100%', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await openFruit(page);
  await takeBrush(page);
  const same = async (points: XY[], alt = false) => {
    await rubOver(page, points, { alt, hold: true });
    // ⌥ turned the stroke as it began.
    expect(await noteShown(page)).toBeGreaterThan(1000);
    await letGo(page);
    await edgeThere(page);
    await expect(paintedOn(page)).toHaveAttribute('data-painted', 'none');
  };
  await same(ON_PEAR);
  const first = await shownAsTaken(page);
  expect(first.same).toBeGreaterThan(0.995);
  expect(first.inside).toBe(0);
  await at100(page);
  const { width, height } = await ui(page).stage.evaluate((stage) => {
    const { width, height } = stage.getBoundingClientRect();
    return { width, height };
  });
  expect([width, height]).toEqual([W, H]);
  await undo(page);
  await same(ON_PLUM);
  const near = await shownAsTaken(page);
  expect(near.same).toBeGreaterThan(0.995);
  expect(near.inside).toBe(0);
});

test('a stroke is seen from its first move until its line is there, held or let go of at once', async ({
  page,
}) => {
  await openFruit(page);
  await takeBrush(page);
  // Not a place the brush was over: what it is found by there is not ready.
  for (const [points, hold] of [
    [ON_LEMON, false],
    [ON_PEAR, true],
  ] as const) {
    await page.evaluate(() => {
      const bare: number[] = [];
      let began = 0;
      const there = (is: string) => !!document.querySelector(is);
      const look = () => {
        const paint = [
          ...document.querySelectorAll('[data-painted] canvas'),
        ].some((canvas) => getComputedStyle(canvas).opacity === '1');
        if (there('[data-selection-edge="there"]')) return;
        const now = performance.now();
        if (began && now - began > 50 && !paint && !there('[data-stroke-live]'))
          bare.push(Math.round(now - began));
        requestAnimationFrame(look);
      };
      addEventListener(
        'pointerdown',
        () => {
          began = performance.now();
          requestAnimationFrame(look);
        },
        { capture: true, once: true },
      );
      Object.assign(window, { __bare: bare });
    });
    await rubOver(page, points, { hold });
    if (hold) {
      await expect(paintedOn(page)).toHaveAttribute('data-painted', 'there');
      await expect(page.locator('[data-stroke-live]')).toHaveCount(0);
      await letGo(page);
    }
    await edgeThere(page);
    expect(
      await page.evaluate(
        () => (window as unknown as { __bare: number[] }).__bare,
      ),
    ).toEqual([]);
    await expect(page.locator('[data-stroke-live]')).toHaveCount(0);
    await undo(page);
    await expect(paintedOn(page)).toHaveAttribute('data-painted', 'none');
  }
});

test('an agent with the same strokes selects the same to the byte', async ({
  page,
}) => {
  await openFruit(page);
  await takeBrush(page);
  const size = Number(await sizeField(page).inputValue());
  await rubOver(page, ON_PEAR, { steps: 1 });
  await edgeThere(page);
  await rubOver(page, ON_PLUM, { steps: 1, alt: true });
  const hand = await digest(page);
  const strokes = [
    { points: await places(page, ON_PEAR), size: share(size), erase: null },
    { points: await places(page, ON_PLUM), size: share(size), erase: true },
  ];
  await undo(page);
  await undo(page);
  await selectArea(page, { kind: 'quick', strokes });
  expect(await digest(page)).toBe(hand);
  // And the hand goes on from it.
  await rubOver(page, ON_LEMON);
  await edgeThere(page);
  expect(await overlap(page, ['pear', 'lemon'], ['plum'])).toBeGreaterThan(
    0.97,
  );
});

test('goes on from what was selected otherwise: a box, all but it', async ({
  page,
}) => {
  await openFruit(page);
  await selectArea(page, {
    kind: 'rect',
    xy: [700 / W, 100 / H, 200 / W, 400 / H],
  });
  await takeBrush(page);
  const box = await digest(page);
  await rubOver(page, ON_LEMON, { alt: true });
  await edgeThere(page);
  // The lemon goes out of the box, and nothing of the table with it.
  expect(
    (
      await maskOf(page, [
        [720, 120],
        [880, 120],
        [720, 480],
        [880, 480],
        [860, 300],
        [890, 250],
      ])
    )?.values,
  ).toEqual([255, 255, 255, 255, 0, 0]);
  await undo(page);
  expect(await digest(page)).toBe(box);
  await rubOver(page, ON_LEMON);
  await edgeThere(page);
  expect(
    (
      await maskOf(page, [
        [720, 120],
        [1000, 300],
        [1020, 320],
        [1050, 300],
      ])
    )?.values,
  ).toEqual([255, 255, 255, 0]);
  await undo(page);
  await page.keyboard.press('ControlOrMeta+Shift+i');
  await rubOver(page, ON_LEMON, { alt: true });
  await edgeThere(page);
  expect(
    (
      await maskOf(page, [
        [1000, 300],
        [1050, 300],
        [720, 300],
      ])
    )?.values,
  ).toEqual([0, 255, 0]);
});

test('with the spreading off it selects as it is painted, soft as it is set, added and taken away', async ({
  page,
}) => {
  await openFruit(page);
  await takeBrush(page);
  const soft = ui(page).column.getByRole('spinbutton', { name: 'Soft edge' });
  await expect(soft).toBeDisabled();
  await spreads(page).click();
  await sizeField(page).fill('80');
  await sizeField(page).press('Enter');
  await sizeField(page).blur();
  await rubOver(page, [
    [500, 400],
    [700, 400],
  ]);
  await edgeThere(page);
  const hard = await maskOf(page, [
    [465, 400],
    [600, 362],
    [600, 438],
    [735, 400],
    [600, 355],
    [600, 445],
  ]);
  expect(hard?.values).toEqual([255, 255, 255, 255, 0, 0]);
  expect(hard?.box?.map((n) => Math.round(n / 4))).toEqual([115, 90, 70, 20]);
  await rubOver(
    page,
    [
      [600, 380],
      [600, 420],
    ],
    { alt: true },
  );
  await edgeThere(page);
  expect(
    (
      await maskOf(page, [
        [600, 400],
        [510, 400],
        [690, 400],
      ])
    )?.values,
  ).toEqual([0, 255, 255]);
  await undo(page);
  await undo(page);
  await soft.fill('100');
  await soft.press('Enter');
  await soft.blur();
  await rubOver(page, [
    [500, 400],
    [700, 400],
  ]);
  await edgeThere(page);
  const softly = await maskOf(page, [
    [600, 400],
    [600, 375],
  ]);
  expect(softly?.values[0]).toBeGreaterThan(240);
  expect(softly?.values[1]).toBeGreaterThan(20);
  expect(softly?.values[1]).toBeLessThan(230);
  expect(softly?.between).toBeGreaterThan(8 * (hard?.between ?? 0));
  // Back on, it stays as it was set.
  await spreads(page).click();
  await expect(soft).toBeDisabled();
  await spreads(page).click();
  await expect(soft).toHaveValue('100');
});

test('its size by the keys, a small brush for a small thing, and called off with Escape', async ({
  page,
}) => {
  await openFruit(page);
  await takeBrush(page);
  const size = async () => Number(await sizeField(page).inputValue());
  const first = await size();
  await page.keyboard.press(']');
  expect(await size()).toBeGreaterThan(first);
  while ((await size()) > 24) await page.keyboard.press('[');
  await page.mouse.move(...(await onScreen(page, FRUIT, [1100, 700])));
  const [shown, wide] = [await ring(page).boundingBox(), await photoBox(page)];
  expect(shown?.width).toBeCloseTo(((await size()) * wide.width) / W, 0);
  await rubOver(page, [
    [1090, 690],
    [1112, 706],
  ]);
  await edgeThere(page);
  expect(await overlap(page, ['far'])).toBeGreaterThan(0.95);
  const far = await digest(page);
  // Escape in the middle of one: nothing of it stays, nor to undo.
  await rubOver(page, ON_LEMON, { hold: true });
  await expect(paintedOn(page)).toHaveAttribute('data-painted', 'there');
  await page.keyboard.press('Escape');
  await expect(paintedOn(page)).toHaveAttribute('data-painted', 'none');
  await letGo(page);
  expect(await digest(page)).toBe(far);
  await undo(page);
  expect(await selectedNow(page)).toBeUndefined();
});

test('by the keyboard alone: the cross, Enter where a stroke begins and ends', async ({
  page,
}) => {
  await openFruit(page);
  await takeBrush(page);
  // Enter puts the cross in the middle of the photo; then over the pear.
  await page.keyboard.press('Enter');
  for (let i = 0; i < 8; i++) await page.keyboard.press('Shift+ArrowLeft');
  await page.keyboard.press('Enter');
  for (let i = 0; i < 6; i++) await page.keyboard.press('Shift+ArrowUp');
  await expect(paintedOn(page)).toHaveAttribute('data-painted', 'there');
  await page.keyboard.press('Enter');
  await edgeThere(page);
  expect(await overlap(page, ['pear'], ['plum'])).toBeGreaterThan(0.9);
  await undo(page);
  expect(await selectedNow(page)).toBeUndefined();
});
