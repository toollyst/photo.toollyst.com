import type { Page } from '@playwright/test';
import { addLayer, call } from '../engine/agent';
import { expect, pixelPng, test, ui } from '../fixtures';
import { at100 } from '../masks/refined';
import type { XY } from '../selection/area-draw';
import {
  apart,
  idle,
  keepPicture,
  openAgain,
  openKept,
  pixelsOf,
} from '../selection/area-work';
import { openThings, THINGS_SIZE } from '../selection/find';
import {
  drawn,
  press,
  type Rgb,
  retouched,
  setLine,
  stroke,
  strokesOver,
  takeRetouch,
} from './retouch';

/*
 * Erasing by hand with a brush (docs/build/items/S-30.md): what is painted
 * one after another is filled as the hand rests, a hole on its own is never
 * filled again for another, and what is painted past its edge makes it wider.
 * The stand-in fills a hole with the color round it.
 */

const SIZE = THINGS_SIZE;
const ERASE = { items: ['erase'] };
const undo = (page: Page) => page.keyboard.press('ControlOrMeta+z');

const layers = async (page: Page) =>
  (await retouched(page)).map(({ kind }) => kind);
/** The strokes each fill's mask has now. */
const holes = async (page: Page) =>
  (await retouched(page))
    .filter(({ kind }) => kind === 'inpaint')
    .map(({ values }) => {
      const area = values.maskSelection as {
        parts: { shape: { strokes?: { erase: boolean }[] } }[];
      };
      return area.parts.flatMap(({ shape }) => shape.strokes ?? []).length;
    });

async function take(page: Page, px: number) {
  await takeRetouch(page, 'erase');
  await setLine(page, 'Brush size', px);
}

test('three places far apart go on one layer, the model run once for each; undone and done again it isn’t', async ({
  page,
}) => {
  const { runs } = await openThings(page, ERASE);
  await take(page, 16);
  const places: [number, number][] = [
    [40, 40],
    [600, 40],
    [40, 380],
  ];
  for (const [i, place] of places.entries()) {
    await press(page, SIZE, place);
    await expect.poll(() => holes(page)).toEqual([i + 1]);
    await drawn(page);
    expect(runs.erase).toBe(i + 1);
  }
  for (let i = 0; i < 3; i++) await undo(page);
  await expect.poll(() => layers(page)).toEqual([]);
  for (let i = 0; i < 3; i++) {
    await page.keyboard.press('ControlOrMeta+Shift+z');
  }
  await expect.poll(() => holes(page)).toEqual([3]);
  await idle(page);
  expect(runs.erase).toBe(3);
});

test('strokes one after another are one fill and one undo; Undo takes the last of them while they wait', async ({
  page,
}) => {
  const { runs } = await openThings(page, ERASE);
  await take(page, 24);
  // The ball, in four goes.
  for (const y of [250, 270, 290, 310]) {
    await stroke(page, SIZE, [
      [390, y],
      [490, y],
    ]);
  }
  await expect(strokesOver(page)).toHaveAttribute('data-strokes-over', '4');
  await undo(page);
  await expect(strokesOver(page)).toHaveAttribute('data-strokes-over', '3');
  await expect.poll(() => holes(page)).toEqual([3]);
  await drawn(page);
  expect(runs.erase).toBe(1);
  await undo(page);
  await expect.poll(() => layers(page)).toEqual([]);
});

test('painted on while it is filled, it is one hole filled once more, and the one erased before is as it was', async ({
  page,
}) => {
  const models = await openThings(page, { ...ERASE, hold: { erase: 1500 } });
  await take(page, 30);
  await press(page, SIZE, [490, 100]);
  await drawn(page);
  await keepPicture(page, 'first');
  const ran = models.runs.erase;
  await stroke(page, SIZE, [
    [400, 280],
    [440, 280],
  ]);
  await expect.poll(() => models.runs.erase).toBe(ran + 1);
  await stroke(page, SIZE, [
    [440, 280],
    [480, 280],
  ]);
  await drawn(page);
  const all = await holes(page);
  expect(all.reduce((sum, n) => sum + n, 0)).toBe(3);
  await keepPicture(page, 'both');
  expect(
    await apart(page, 'first', 'both', [350, 230, 540, 330]),
  ).toMatchObject({ outside: 0 });
});

test('what is painted as the tool is put down is erased, and what waits is in a file made meanwhile', async ({
  page,
}) => {
  await openThings(page, ERASE);
  await keepPicture(page, 'as it was');
  await take(page, 40);
  await press(page, SIZE, [440, 280]);
  // Not at rest yet.
  await keepPicture(page, 'exported');
  const gone = await apart(page, 'as it was', 'exported');
  expect(gone.count).toBeGreaterThan(800);
  await stroke(page, SIZE, [
    [60, 60],
    [90, 60],
  ]);
  await page.keyboard.press('v');
  await expect.poll(() => holes(page)).toEqual([2]);
  await drawn(page);
});

test('taken back where the brush goes, the photo is there as it was', async ({
  page,
}) => {
  await openThings(page, ERASE);
  await keepPicture(page, 'as it was');
  await take(page, 60);
  await press(page, SIZE, [440, 280]);
  await drawn(page);
  await setLine(page, 'Brush size', 10);
  await page.keyboard.down('Alt');
  await stroke(page, SIZE, [
    [430, 280],
    [450, 280],
  ]);
  await page.keyboard.up('Alt');
  await expect.poll(() => holes(page)).toEqual([2]);
  await drawn(page);
  await keepPicture(page, 'back');
  // All of what the brush was on, but the pixels its edge halves.
  const changed = await apart(page, 'as it was', 'back');
  expect(changed.count).toBeGreaterThan(500);
  const kept = await page.evaluate(() => {
    const { __pictures: all = {} } = window as unknown as {
      __pictures?: Record<string, ImageData>;
    };
    const [a, b] = [all['as it was'], all.back];
    let off = 0;
    for (let y = 277; y < 283; y++) {
      for (let x = 430; x < 450; x++) {
        const i = (y * a.width + x) * 4;
        for (let c = 0; c < 4; c++) if (a.data[i + c] !== b.data[i + c]) off++;
      }
    }
    return off;
  });
  expect(kept).toBe(0);
  // All of it: the layer goes with the last of it.
  await setLine(page, 'Brush size', 200);
  await page.keyboard.press('x');
  await press(page, SIZE, [440, 280]);
  await expect.poll(() => layers(page)).toEqual([]);
});

test('all that is painted is filled whole, by a brush of 1 px too, and nothing changes past its margin', async ({
  page,
}) => {
  const WIRES: XY = [900, 600];
  const wall = (x: number, y: number): Rgb => {
    const grain = (x * 7 + y * 13) % 11;
    return [150 + grain, 140 + grain, 130 + grain];
  };
  /** Lines painted over just so: how wide each is, and where. */
  const wires = [
    { wide: 1, y: 150 },
    { wide: 41, y: 400 },
  ];
  const on = (x: number, y: number) =>
    wires.some(
      ({ wide, y: at }) =>
        x >= 400 && x < 460 && Math.abs(y - at) <= (wide - 1) / 2,
    );
  await openThings(page, {
    ...ERASE,
    file: {
      name: 'wires.png',
      mimeType: 'image/png',
      buffer: pixelPng(...WIRES, (x, y) => (on(x, y) ? [0, 0, 0] : wall(x, y))),
    },
  });
  await at100(page);
  for (const { wide, y } of wires) {
    await keepPicture(page, 'before');
    await take(page, wide);
    const half = wide / 2;
    // Its round ends go past the line's.
    await stroke(page, WIRES, [
      [400, y + 0.5],
      [460, y + 0.5],
    ]);
    await expect.poll(async () => (await holes(page)).flat()).not.toEqual([]);
    await drawn(page);
    await keepPicture(page, 'after');
    const line = Array.from(
      { length: 60 * wide },
      (_, i): XY => [400 + (i % 60), y - (wide - 1) / 2 + Math.floor(i / 60)],
    );
    const darkest = (await pixelsOf(page, 'after', line)).map((color) =>
      Math.min(...color),
    );
    expect(Math.min(...darkest), `${wide} px`).toBeGreaterThan(120);
    // Half as wide as the brush, 0.15 to 1.2 % of the shorter side.
    const margin = Math.min(7.2, Math.max(0.9, half));
    const past = Math.ceil(half + margin) + 1;
    expect(
      await apart(page, 'before', 'after', [
        400 - past,
        y - past,
        460 + past,
        y + 1 + past,
      ]),
    ).toMatchObject({ outside: 0 });
    await undo(page);
    await expect.poll(() => layers(page)).toEqual([]);
    await page.keyboard.press('v');
  }
});

test('gathered, they wait for Done; Undo and Start over are the hand’s', async ({
  page,
}) => {
  await openThings(page, ERASE);
  await take(page, 30);
  await ui(page).column.locator('[data-erase-gathers]').click();
  await press(page, SIZE, [440, 280]);
  await press(page, SIZE, [490, 100]);
  await page.waitForTimeout(900);
  expect(await layers(page)).toEqual([]);
  await expect(strokesOver(page)).toHaveAttribute('data-strokes-over', '2');
  await ui(page).column.locator('[data-erase-gathered]').click();
  await expect
    .poll(async () => (await holes(page)).reduce((a, b) => a + b, 0))
    .toBe(2);
});

test('stopped at the third, that one goes alone and nothing is worked out again', async ({
  page,
}) => {
  const models = await openThings(page, { ...ERASE, hold: { erase: 1200 } });
  await take(page, 16);
  for (const place of [
    [40, 40],
    [600, 40],
  ] as const) {
    await press(page, SIZE, [...place]);
    await expect.poll(() => layers(page)).not.toEqual([]);
    await drawn(page);
  }
  await keepPicture(page, 'two');
  const ran = models.runs.erase;
  await press(page, SIZE, [40, 380]);
  await expect.poll(() => models.runs.erase).toBe(ran + 1);
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
  await expect.poll(() => holes(page)).toEqual([2]);
  await idle(page);
  await keepPicture(page, 'stopped');
  expect(await apart(page, 'two', 'stopped')).toMatchObject({ count: 0 });
  expect(models.runs.erase).toBe(ran + 1);
});

test.describe('on the disk', () => {
  test.use({ diskProfile: true });

  test('opened again, a hole more has only that one filled', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const { runs } = await openKept(page);
    await take(page, 16);
    await press(page, SIZE, [40, 40]);
    await drawn(page);
    await press(page, SIZE, [600, 40]);
    await expect.poll(() => holes(page)).toEqual([2]);
    await drawn(page);
    await keepPicture(page, 'kept');
    expect(runs.erase).toBe(2);
    await openAgain(page);
    await idle(page);
    await keepPicture(page, 'again');
    expect(runs.erase).toBe(2);
    await take(page, 16);
    await press(page, SIZE, [40, 380]);
    await expect.poll(() => holes(page)).toEqual([3]);
    await drawn(page);
    expect(runs.erase).toBe(3);
  });

  test('a wire across the photo is filled piece by piece, each from what is round it; stopped, it is as it was, and opened again it is as it was left', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const WIRE: XY = [3000, 1000];
    const wireAt = (x: number) => 200 + x / 5;
    const wallAt = (x: number): Rgb => [40 + x / 15, 120, 220 - x / 20];
    const file = {
      name: 'wire.png',
      mimeType: 'image/png',
      buffer: pixelPng(...WIRE, (x, y) =>
        Math.abs(y - wireAt(x)) < 5 ? [0, 0, 0] : wallAt(x),
      ),
    };
    const { runs } = await openKept(page, file, { hold: { erase: 250 } });
    await keepPicture(page, 'before');
    await take(page, 24);
    const erase = async () => {
      await stroke(
        page,
        WIRE,
        [4, 1000, 2000, 2996].map((x): XY => [x, wireAt(x)]),
      );
      await expect.poll(() => holes(page)).toEqual([1]);
    };
    await erase();
    // The whole of it at once on the small copy, then a piece at a time.
    await expect.poll(() => runs.erase).toBeGreaterThan(3);
    await page.getByRole('button', { name: 'Stop', exact: true }).click();
    await expect.poll(() => layers(page)).toEqual([]);
    await drawn(page);
    await keepPicture(page, 'stopped');
    expect(await apart(page, 'before', 'stopped')).toMatchObject({ count: 0 });

    await erase();
    await drawn(page);
    const ran = runs.erase;
    expect(ran).toBeLessThan(30);
    await keepPicture(page, 'filled');
    const places = Array.from({ length: 30 }, (_, i) => 20 + i * 100);
    const along = (name: string) =>
      pixelsOf(
        page,
        name,
        places.map((x): XY => [x, wireAt(x)]),
      );
    /** How far the fill is from the wall there, at most. */
    const off = (colors: number[][]) =>
      Math.max(
        ...colors.flatMap((color, i) =>
          wallAt(places[i]).map((n, c) => Math.abs(n - color[c])),
        ),
      );
    // The stand-in fills with the color it sees: all of the wall's, or that near.
    const filled = await along('filled');
    expect(off(filled)).toBeLessThan(16);

    await openAgain(page);
    await idle(page);
    await keepPicture(page, 'again');
    expect(await along('again')).toEqual(filled);
    expect(runs.erase).toBe(ran);

    // One made before stays filled as a whole.
    const [{ id }] = await retouched(page);
    await call(page, 'set_values', {
      photoId: null,
      stepId: id,
      values: null,
      props: { 'layer.pieces': false },
    });
    await drawn(page);
    await keepPicture(page, 'whole');
    expect(off(await along('whole'))).toBeGreaterThan(60);
  });
});

test('under every adjustment of the photo: the exposure dragged to its end fills nothing again', async ({
  page,
}) => {
  const { runs } = await openThings(page, ERASE);
  await addLayer(page, 'layer:adjust', { exposure: 0.1 });
  await idle(page);
  await take(page, 40);
  await press(page, SIZE, [440, 280]);
  await drawn(page);
  expect(await layers(page)).toEqual(['inpaint', 'adjust']);
  const ran = runs.erase;
  await addLayer(page, 'layer:adjust', { exposure: 2 });
  await idle(page);
  expect(runs.erase).toBe(ran);
});
