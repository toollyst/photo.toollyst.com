import type { Locator, Page } from '@playwright/test';
import { call, exported } from '../engine/agent';
import { expect, pixelPng, test, ui } from '../fixtures';
import { drawn, type Rgb, retouched, setLine } from '../retouch/retouch';
import { onScreen, title, type XY } from '../selection/area-draw';
import {
  apart,
  doWork,
  keepPicture,
  openAgain,
  openKept,
  pixelsOf,
  work,
} from '../selection/area-work';
import { finder, openThings } from '../selection/find';
import { edgeThere, selectArea, useSelection } from '../selection/selection';

/*
 * What is selected moved and copied by hand (docs/build/items/S-29.md): it
 * follows the hand as it will be, is one layer whatever is changed of it
 * after, and where it was is filled once.
 */

const SIZE: XY = [600, 400];
/** The middle and radius of a ball, striped so its turn shows, on a wall lit from the left. */
const BALL = { at: [440, 260] as XY, r: 40 };

const wallAt = (x: number, y: number): Rgb => [
  90 + x / 8,
  110 + y / 10,
  150 - x / 12,
];
/** `plain`: no corner of it in another color. */
const colorAt = (x: number, y: number, plain: boolean): Rgb => {
  const [dx, dy] = [x - BALL.at[0], y - BALL.at[1]];
  if (dx * dx + dy * dy >= BALL.r * BALL.r) return wallAt(x, y);
  return dx > 0 && dy < 0 && !plain
    ? [230, 190, 40]
    : [60 + (dy + 40) / 4, 70 + (dx + 40) / 3, 170];
};
const file = (scale = 1, plain = false) => ({
  name: 'ball.png',
  mimeType: 'image/png',
  buffer: pixelPng(SIZE[0] * scale, SIZE[1] * scale, (x, y) =>
    colorAt(x / scale, y / scale, plain),
  ),
});

const undo = (page: Page) => page.keyboard.press('ControlOrMeta+z');
const lifts = async (page: Page) =>
  (await retouched(page)).filter(({ kind }) => kind === 'patch');
const lift = async (page: Page) => (await lifts(page))[0]?.values;
/** How far it is put down, in pixels, its size and turn. */
const put = async (page: Page) => {
  const values = await lift(page);
  if (!values) return null;
  const px = (key: string) => Math.round((Number(values[key]) / 100) * SIZE[1]);
  return {
    by: [px('byX'), px('byY')],
    size: [values.scaleX, values.scaleY],
    turn: values.turn,
  };
};
const box = (page: Page) => page.locator('[data-lift]').getByRole('button');

/** A circle round the ball, `more` pixels wider. */
const selectBall = async (page: Page, more = 0) => {
  const r = BALL.r + more;
  await selectArea(page, {
    kind: 'ellipse',
    xy: [
      (BALL.at[0] - r) / SIZE[0],
      (BALL.at[1] - r) / SIZE[1],
      (2 * r) / SIZE[0],
      (2 * r) / SIZE[1],
    ],
  });
  await edgeThere(page);
};

async function drag(page: Page, from: XY, to: XY, { hold = false } = {}) {
  await page.mouse.move(...(await onScreen(page, SIZE, from)));
  await page.mouse.down();
  await page.mouse.move(...(await onScreen(page, SIZE, to)), { steps: 6 });
  if (!hold) await page.mouse.up();
}

/** Takes the ball up to move it, from what is selected. */
async function takeUp(page: Page, more = 0) {
  await selectBall(page, more);
  await doWork(page, 'move');
  await expect(box(page)).toBeVisible();
}

/** The colors the stage shows round a pixel of the photo, `r` round, without what lies over the photo. */
async function seenRound(page: Page, [x, y]: XY, r: number) {
  const quiet = await page.addStyleTag({
    content:
      '[data-lift], [data-selection-edge] { visibility: hidden !important }',
  });
  const [left, top] = await onScreen(page, SIZE, [x - r, y - r]);
  const [right, bottom] = await onScreen(page, SIZE, [x + r, y + r]);
  const shot = await page.screenshot({
    clip: { x: left, y: top, width: right - left, height: bottom - top },
  });
  await quiet.evaluate((style) => (style as Element).remove());
  return shot.toString('base64');
}

/** The most two shots of a circle are apart, in levels. */
const mostApart = (page: Page, a: string, b: string) =>
  page.evaluate(
    async ([a, b]) => {
      const read = async (data: string) => {
        const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
        const bitmap = await createImageBitmap(new Blob([bytes]));
        const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
        const context = canvas.getContext('2d');
        if (!context) throw new Error('no canvas');
        context.drawImage(bitmap, 0, 0);
        return context.getImageData(0, 0, bitmap.width, bitmap.height);
      };
      const [one, two] = [await read(a), await read(b)];
      const { width, height } = one;
      let most = 0;
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          if (Math.hypot(x - width / 2, y - height / 2) > width / 2) continue;
          const at = (y * width + x) * 4;
          for (let c = 0; c < 3; c++) {
            most = Math.max(
              most,
              Math.abs(one.data[at + c] - two.data[at + c]),
            );
          }
        }
      }
      return most;
    },
    [a, b] as const,
  );

test('what is selected is dragged to its place, and taken up again, sized, turned and mirrored: one layer, an undo each', async ({
  page,
}) => {
  const { runs } = await openThings(page, { items: ['erase'], file: file() });
  await takeUp(page, 8);
  await keepPicture(page, 'before');
  await drag(page, BALL.at, [240, 160]);
  await expect.poll(() => put(page)).toMatchObject({ by: [-200, -100] });
  await drawn(page);
  await keepPicture(page, 'moved');
  const [there, was] = await pixelsOf(page, 'moved', [[230, 170], BALL.at]);
  // The ball is where it was put, and gone from where it was.
  expect(there[2]).toBeGreaterThan(there[0] + 60);
  expect(was[2]).toBeLessThan(was[0] + 60);
  expect(runs.erase).toBe(1);

  // Again by its box, by the keys, a corner, the lines and the tiles.
  await drag(page, [240, 160], [200, 230]);
  await expect.poll(() => put(page)).toMatchObject({ by: [-240, -30] });
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => put(page)).toMatchObject({ by: [-239, -30] });
  await drawn(page);
  const corner = await onScreen(page, SIZE, [249, 278]);
  await page.mouse.move(...corner);
  await page.mouse.down();
  await page.mouse.move(corner[0] + 24, corner[1] + 24, { steps: 4 });
  await page.mouse.up();
  await expect
    .poll(async () => Number((await put(page))?.size[0]))
    .toBeGreaterThan(120);
  await setLine(page, 'Angle', 30);
  await expect.poll(async () => (await put(page))?.turn).toBe(30);
  await ui(page).column.locator('[data-lift-flip="across"]').click();
  await expect.poll(async () => (await put(page))?.turn).toBe(-30);
  expect(Number((await put(page))?.size[0])).toBeLessThan(0);
  expect(await lifts(page)).toHaveLength(1);
  await drawn(page);
  // Where it was is as it was filled the first time.
  expect(runs.erase).toBe(1);

  for (const turn of [30, 0]) {
    await undo(page);
    await expect.poll(async () => (await put(page))?.turn).toBe(turn);
  }
  await undo(page);
  await expect.poll(async () => (await put(page))?.size).toEqual([100, 100]);
  expect((await put(page))?.by).toEqual([-239, -30]);
  await undo(page);
  await expect.poll(async () => (await put(page))?.by).toEqual([-240, -30]);
  await undo(page);
  await expect.poll(async () => (await put(page))?.by).toEqual([-200, -100]);
  await undo(page);
  await expect.poll(() => lifts(page)).toEqual([]);
  await drawn(page);
  await keepPicture(page, 'after');
  expect(await apart(page, 'before', 'after')).toMatchObject({ count: 0 });
});

// At 100 %, pixel for pixel; and a photo larger than its preview, whole on
// the screen: made smaller, a hard edge lies otherwise on the screen's pixels
// where it was and where it goes, so none is looked at.
for (const [match, scale] of [
  [0, 1],
  [100, 1],
  [0, 5],
  [100, 5],
]) {
  test(`let go of, it is as it was in the hand: match light ${match}, ${600 * scale} pixels wide`, async ({
    page,
  }) => {
    await openThings(page, {
      items: ['erase'],
      file: file(scale, scale > 1),
    });
    const seen = scale > 1 ? 36 : BALL.r;
    await takeUp(page, 6);
    await setLine(page, 'Match light', match);
    await drag(page, BALL.at, [150, 120], { hold: true });
    await expect(page.locator('[data-stroke-live="lifted"]')).toHaveCount(1);
    const inHand = await seenRound(page, [150, 120], seen);
    await page.mouse.up();
    await expect.poll(() => lifts(page)).toHaveLength(1);
    const letGo = await seenRound(page, [150, 120], seen);
    await drawn(page);
    const after = await seenRound(page, [150, 120], seen);
    expect(await mostApart(page, inHand, letGo)).toBeLessThanOrEqual(1);
    expect(await mostApart(page, inHand, after)).toBeLessThanOrEqual(3);

    // Taken up again, from another place, larger and turned.
    await setLine(page, 'Size', 130);
    await setLine(page, 'Angle', 40);
    await drawn(page);
    await page.waitForTimeout(500);
    await drag(page, [150, 120], [260, 260], { hold: true });
    await expect(page.locator('[data-stroke-live="lifted"]')).toHaveCount(1);
    // Nothing is left of it where it was a moment ago.
    const left = await seenRound(page, [150, 120], 20);
    const again = await seenRound(page, [260, 260], seen);
    await page.mouse.up();
    await expect.poll(async () => (await put(page))?.by).toEqual([-180, 0]);
    await drawn(page);
    expect(
      await mostApart(page, left, await seenRound(page, [150, 120], 20)),
    ).toBeLessThanOrEqual(3);
    expect(
      await mostApart(page, again, await seenRound(page, [260, 260], seen)),
    ).toBeLessThanOrEqual(3);
  });
}

for (const scale of [1, 5]) {
  test(`its soft rim loses what was behind it, in the hand as after: ${600 * scale} pixels wide`, async ({
    page,
  }) => {
    // The ball fades into white, and goes where it is dark.
    const soft = pixelPng(SIZE[0] * scale, SIZE[1] * scale, (x, y): Rgb => {
      const far = Math.hypot(x / scale - BALL.at[0], y / scale - BALL.at[1]);
      const share = Math.min(1, Math.max(0, (far - BALL.r) / 10 + 0.5));
      if (x / scale < 300) return [20, 20, 90];
      return [190, 40, 40].map((v) => v + (255 - v) * share) as Rgb;
    });
    await openThings(page, {
      items: ['erase'],
      file: { name: 'soft.png', mimeType: 'image/png', buffer: soft },
    });
    await selectBall(page);
    await useSelection(page, { action: 'feather', amount: 5 });
    await edgeThere(page);
    await doWork(page, 'move');
    await expect(box(page)).toBeVisible();
    await setLine(page, 'Match light', 0);
    const seen = async (fringe: number) => {
      await setLine(page, 'Color fringe', fringe);
      await drag(page, BALL.at, [150, 120], { hold: true });
      await expect(page.locator('[data-stroke-live="lifted"]')).toHaveCount(1);
      const shown = await seenRound(page, [150, 120], BALL.r + 12);
      if (!fringe) await page.keyboard.press('Escape');
      await page.mouse.up();
      return shown;
    };
    const asItWas = await seen(0);
    const inHand = await seen(100);
    expect(await mostApart(page, asItWas, inHand)).toBeGreaterThan(20);
    await expect
      .poll(async () => (await lift(page))?.maskDecontaminate)
      .toBe(100);
    await drawn(page);
    const after = await seenRound(page, [150, 120], BALL.r + 12);
    expect(await mostApart(page, inHand, after)).toBeLessThanOrEqual(6);
  });
}

test('an agent that says the same makes the same, to the byte', async ({
  page,
}) => {
  await openThings(page, { items: ['erase'], file: file() });
  await takeUp(page, 8);
  await drag(page, BALL.at, [240, 160]);
  await expect.poll(() => lifts(page)).toHaveLength(1);
  await setLine(page, 'Size', 140);
  await setLine(page, 'Angle', 15);
  await setLine(page, 'Match light', 60);
  await expect.poll(async () => (await lift(page))?.match).toBe(60);
  await drawn(page);
  const byHand = await exported(page);
  const values = await lift(page);
  for (let i = 0; i < 4; i++) await undo(page);
  await expect.poll(() => lifts(page)).toEqual([]);
  await call(page, 'retouch', {
    photoId: null,
    kind: 'move',
    strokes: null,
    box: null,
    by: [-200 / SIZE[0], -100 / SIZE[1]],
    put: { width: 140, height: 140, angle: 15, light: 60 },
    stepId: null,
  });
  const byAgent = await exported(page);
  expect(await lift(page)).toEqual(values);
  expect(byAgent.base64 === byHand.base64).toBe(true);
});

test('copied, what was there is there still to the pixel, and what goes past the photo is cut', async ({
  page,
}) => {
  const { runs } = await openThings(page, { items: ['erase'], file: file() });
  await takeUp(page);
  await keepPicture(page, 'before');
  await ui(page).column.locator('[data-patch-mode="extend"]').click();
  await drag(page, BALL.at, [590, 60]);
  await expect.poll(() => put(page)).toMatchObject({ by: [150, -200] });
  await drawn(page);
  await keepPicture(page, 'copied');
  const changed = await apart(page, 'before', 'copied', [549, 19, 600, 101]);
  expect(changed.outside).toBe(0);
  expect(changed.count).toBeGreaterThan(1000);
  expect(runs.erase).toBe(0);
  // It becomes a move and a copy again, one edit each.
  await ui(page).column.locator('[data-patch-mode="move"]').click();
  await expect.poll(async () => (await lift(page))?.mode).toBe('move');
  await drawn(page);
  expect(runs.erase).toBe(1);
  await undo(page);
  await expect.poll(async () => (await lift(page))?.mode).toBe('extend');
});

test('without the model it waits in the hand: from around it, or let go of, it is where it was', async ({
  page,
}) => {
  await openThings(page, { items: [], file: file() });
  await takeUp(page, 8);
  await drag(page, BALL.at, [240, 160]);
  const { column } = ui(page);
  const card = column.locator('[data-models-card]');
  await expect(card).toBeVisible();
  await expect(page.locator('[data-stroke-live="lifted"]')).toHaveCount(1);
  expect(await lifts(page)).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(card).toHaveCount(0);
  await expect(page.locator('[data-stroke-live]')).toHaveCount(0);
  expect(await lifts(page)).toEqual([]);

  await drag(page, BALL.at, [240, 160]);
  await expect(card).toBeVisible();
  await card.getByRole('button', { name: 'From around' }).click();
  await expect
    .poll(() => lift(page))
    .toMatchObject({ mode: 'move', fill: 'texture' });
  await drawn(page);
  await keepPicture(page, 'moved');
  const [was] = await pixelsOf(page, 'moved', [BALL.at]);
  expect(was[2]).toBeLessThan(was[0] + 60);
});

test('stopped while where it was is filled, nothing was moved', async ({
  page,
}) => {
  await openThings(page, {
    items: ['erase'],
    file: file(),
    hold: { erase: 6000 },
  });
  await takeUp(page, 8);
  await keepPicture(page, 'before');
  await drag(page, BALL.at, [240, 160]);
  const pill = page.locator('[data-long-layer="stage"]');
  await expect(pill).toBeVisible();
  await expect.poll(() => lifts(page)).toHaveLength(1);
  // It is seen where it was put meanwhile.
  await expect(page.locator('[data-strokes-over]')).toHaveCount(1);
  await pill.getByRole('button').click();
  await expect.poll(() => lifts(page)).toEqual([]);
  await expect(pill).toHaveCount(0);
  await drawn(page);
  await keepPicture(page, 'after');
  expect(await apart(page, 'before', 'after')).toMatchObject({ count: 0 });
  // And it can be taken up once more.
  await expect(box(page)).toBeVisible();
});

test('by the keyboard alone it is found, taken up, moved, sized, turned and let go of', async ({
  page,
}) => {
  await openThings(page, {
    items: ['erase', 'cutout'],
    file: file(),
  });
  /** Goes to a button by Tab, as a hand on the keys does, and presses it. */
  const goPress = async (to: Locator) => {
    await expect(to).toBeVisible();
    for (let i = 0; i < 120; i++) {
      if (await to.evaluate((at) => at === document.activeElement)) break;
      await page.keyboard.press('Tab');
    }
    await expect(to).toBeFocused();
    await page.keyboard.press('Enter');
  };
  await page.keyboard.press('l');
  await goPress(finder(page, 'subject'));
  await expect(title(page)).toContainText('Subject');
  await edgeThere(page);
  await goPress(work(page).locator('[data-work="more"]'));
  await page
    .getByRole('menu')
    .getByRole('menuitem', { name: 'Move or copy' })
    .waitFor();
  for (let i = 0; i < 12; i++) {
    const on = await page.evaluate(
      () => (document.activeElement as HTMLElement)?.dataset.work,
    );
    if (on === 'move') break;
    await page.keyboard.press('ArrowDown');
  }
  await page.keyboard.press('Enter');
  await expect(box(page)).toBeVisible();
  await page.keyboard.press('Shift+ArrowLeft');
  await expect.poll(() => put(page)).toMatchObject({ by: [-10, 0] });
  await page.keyboard.press('Shift+ArrowLeft');
  await page.keyboard.press('ArrowUp');
  await expect.poll(() => put(page)).toMatchObject({ by: [-20, -1] });
  await goPress(box(page));
  await page.keyboard.press(']');
  await expect.poll(async () => (await put(page))?.turn).toBeGreaterThan(0);
  await page.keyboard.press('Alt+Shift+ArrowRight');
  await expect
    .poll(async () => Number((await put(page))?.size[0]))
    .toBeGreaterThan(100);
  await goPress(ui(page).column.locator('[data-lift-flip="across"]'));
  await expect
    .poll(async () => Number((await put(page))?.size[0]))
    .toBeLessThan(0);
  expect(await lifts(page)).toHaveLength(1);
  await page.keyboard.press('Escape');
  await expect(box(page)).toHaveCount(0);
  await drawn(page);
  expect(await lifts(page)).toHaveLength(1);
});

test('more than half of the photo isn’t moved, and why is said', async ({
  page,
}) => {
  await openThings(page, { items: ['erase'], file: file() });
  await selectArea(page, { kind: 'rect', xy: [0.05, 0.05, 0.8, 0.8] });
  await edgeThere(page);
  await doWork(page, 'move');
  await expect(box(page)).toBeVisible();
  await drag(page, [300, 200], [340, 220]);
  await expect(
    page.getByText('That is more than half of the photo'),
  ).toBeVisible();
  expect(await lifts(page)).toEqual([]);
  await expect(page.locator('[data-stroke-live]')).toHaveCount(0);
});

test.describe('kept', () => {
  // A private window has too little room for what is kept.
  test.use({ diskProfile: true });

  test('where it was is filled once: dragged thrice more, sized, turned, and opened again', async ({
    page,
  }) => {
    const { runs } = await openKept(page, file());
    await takeUp(page, 8);
    await drag(page, BALL.at, [240, 160]);
    await expect.poll(() => lifts(page)).toHaveLength(1);
    await drawn(page);
    expect(runs.erase).toBe(1);
    let at: XY = [240, 160];
    for (const to of [
      [150, 100],
      [300, 300],
      [120, 200],
    ] as XY[]) {
      await drag(page, at, to);
      await expect
        .poll(async () => (await put(page))?.by)
        .toEqual([to[0] - BALL.at[0], to[1] - BALL.at[1]]);
      await drawn(page);
      at = to;
    }
    await setLine(page, 'Size', 150);
    await setLine(page, 'Angle', -20);
    await drawn(page);
    const { base64: closed } = await exported(page);
    await openAgain(page);
    await expect.poll(() => lifts(page)).toHaveLength(1);
    const { base64: opened } = await exported(page);
    expect(opened === closed).toBe(true);
    expect(runs.erase).toBe(1);
  });
});
