import {
  findLens,
  LENSFUN_CONTAX,
  lensProfileFor,
  profileStretch,
  readLensDatabase,
} from '@photo/engine/testing';
import type { Page } from '@playwright/test';

import type { XY } from './area-draw';
import {
  buildingPhoto,
  clearEdges,
  fisheyeSea,
  leansOf,
} from './building-photo';
import { openGroup, pickStep } from './column';
import {
  addLayer,
  colorsAt,
  decode,
  exported,
  openImage,
  photoOf,
  start,
} from './engine/agent';
import { expect, expectNoCutText, settle, test, ui } from './fixtures';

/*
 * The photo's lens and its perspective by hand (docs/build/items/S-15.md):
 * the lens found or chosen where its switch is, walls stood up by a press
 * or by lines drawn along them, and a horizon a fisheye bent made straight.
 */

type Step = { id: string; toolId: string; values: Record<string, unknown> };
const canvas = async (page: Page): Promise<Step[]> =>
  ((await photoOf(page, null, 'layers')) as { canvas?: Step[] }).canvas ?? [];
const lensOf = async (page: Page) =>
  (await canvas(page)).find(({ toolId }) => toolId === 'layer:lens-correction')
    ?.values ?? null;

/** How far the lens leans the photo either way: a photo on its side has it across. */
const keystone = async (page: Page) => {
  const { vertical = 0, horizontal = 0 } = (await lensOf(page)) ?? {};
  return Math.abs(Number(vertical)) + Math.abs(Number(horizontal));
};

/** lensfun's files: Contax's as served, the rest broken; or all of them (as when offline). */
const serve = (page: Page, there: () => boolean = () => true) =>
  page.route('https://cdn.jsdelivr.net/gh/lensfun/**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/xml',
      body:
        there() && route.request().url().endsWith('/contax.xml')
          ? LENSFUN_CONTAX
          : '',
    }),
  );

/** Places all over the photo. */
const GRID = [...Array(15).keys()].flatMap((i) =>
  [...Array(10).keys()].map((j): XY => [(i + 0.5) / 15, (j + 0.5) / 10]),
);

const DISTAGON = 'Contax Zeiss 21mm f/2.8 Distagon';
/** What that lens does, on a photo that says nothing of how it was taken. */
function distagon() {
  const [found] = findLens(readLensDatabase(LENSFUN_CONTAX), {
    lens: DISTAGON,
  });
  const profile = lensProfileFor(found.lens, {
    focal: 0,
    crop: found.lens.crop,
  });
  if (!profile) throw new Error('no profile');
  return (r: number) => profileStretch(profile, r);
}

const profile = (page: Page) =>
  ui(page).column.getByRole('switch', { name: 'Lens profile' });
const finder = (page: Page) =>
  ui(page).column.getByRole('region', { name: 'Choose the lens' });

test('a photo that doesn’t say its lens: it is chosen right there by a part of its name, and off again', async ({
  page,
}) => {
  let online = false;
  await serve(page, () => online);
  await start(page);
  await openImage(page, buildingPhoto({ width: 600, height: 450 }));
  const group = await openGroup(page, 'Lens');
  const before = await colorsAt(page, GRID);
  await profile(page).click();
  // Not connected: it says so there, and is tried again there.
  await finder(page).getByRole('searchbox').fill('con');
  await expect(finder(page)).toContainText('The lens profiles did not load.');
  online = true;
  await finder(page).getByRole('button', { name: 'Try again' }).click();
  await expect(finder(page).locator('[data-lens]').first()).toBeVisible();
  const names = await finder(page).locator('[data-lens]').allTextContents();
  expect(new Set(names).size).toBe(names.length);
  await expect(
    finder(page).getByRole('link', { name: 'lensfun' }),
  ).toBeVisible();
  await expect(finder(page)).toContainText('CC BY-SA 3.0');
  await expectNoCutText(page, 'Lens');
  await finder(page).getByRole('searchbox').press('ArrowDown');
  await expect(finder(page).locator('[data-lens]').first()).toBeFocused();
  await finder(page).getByRole('button', { name: DISTAGON }).click();
  await expect(finder(page)).toHaveCount(0);
  await expect(profile(page)).toBeChecked();
  await expect(group).toContainText(DISTAGON);
  expect((await lensOf(page))?.profile).toBe(DISTAGON);
  expect(await colorsAt(page, GRID)).not.toEqual(before);

  // Off, the photo is as it was.
  await profile(page).click();
  await expect
    .poll(async () => (await lensOf(page))?.profile ?? null)
    .toBeNull();
  expect(await colorsAt(page, GRID)).toEqual(before);
});

/** A place of the photo as it shows, on the screen. */
async function onPhoto(page: Page, [x, y]: XY): Promise<XY> {
  const box = await page.locator('[data-line-stage]').boundingBox();
  if (!box) throw new Error('no lines to draw');
  return [box.x + box.width * x, box.y + box.height * y];
}
async function drawLine(page: Page, from: XY, to: XY) {
  await page.mouse.move(...(await onPhoto(page, from)));
  await page.mouse.down();
  await page.mouse.move(...(await onPhoto(page, to)), { steps: 5 });
  await page.mouse.up();
}

const drawnLines = (page: Page) =>
  page.locator('[data-line-stage]').getAttribute('data-lines');

/** Where the walls are on the photo as it is seen: down the screen, by their colors. */
async function wallsSeen(page: Page): Promise<[XY, XY][]> {
  const file = await exported(page);
  const { width } = await decode(page, file);
  const find = async (row: number) => {
    const { pixels } = await decode(
      page,
      file,
      Array.from({ length: width }, (_, x): XY => [(x + 0.5) / width, row]),
    );
    const red = pixels.findIndex(([r, g, b]) => r > 150 && g < 90 && b < 90);
    const blue = pixels.findLastIndex(
      ([r, g, b]) => b > 150 && r < 90 && g < 100,
    );
    return [red / width, (blue + 1) / width];
  };
  const [top, bottom] = [await find(0.25), await find(0.75)];
  return [
    [
      [top[0], 0.25],
      [bottom[0], 0.75],
    ],
    [
      [top[1], 0.25],
      [bottom[1], 0.75],
    ],
  ];
}

type Case = {
  name: string;
  photo: () => ReturnType<typeof buildingPhoto>;
  prepare?: (page: Page) => Promise<unknown>;
};
const CASES: Case[] = [
  { name: 'as it was opened', photo: () => buildingPhoto() },
  {
    name: 'turned from its side, straightened and cropped',
    photo: () => buildingPhoto({ sideways: true }),
    prepare: async (page) => {
      await addLayer(page, 'layer:transform', { rotate: 90, angle: -2 });
      await addLayer(page, 'layer:crop', {
        area: { x: 0.03, y: 0.1, width: 0.94, height: 0.85 },
      });
    },
  },
  {
    name: 'with its lens profile on',
    photo: () => buildingPhoto({ lens: distagon() }),
    prepare: async (page) => {
      await openGroup(page, 'Lens');
      await profile(page).click();
      await finder(page).getByRole('searchbox').fill('distagon');
      await finder(page).getByRole('button', { name: DISTAGON }).click();
      await expect(profile(page)).toBeChecked();
    },
  },
];

/** The photo of a case, as it is before its walls are stood up; its own values in the column. */
async function openCase(page: Page, { photo, prepare }: Case) {
  await serve(page);
  await start(page);
  await openImage(page, photo());
  await prepare?.(page);
  await pickStep(page, 'source');
}

for (const each of CASES) {
  test(`Upright stands the walls of a photo up, ${each.name}`, async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await openCase(page, each);
    const turn = (await canvas(page)).find(
      ({ toolId }) => toolId === 'layer:transform',
    )?.values;
    const group = await openGroup(page, 'Perspective');
    await group.getByRole('button', { name: 'Upright' }).click();
    await expect
      .poll(() => keystone(page), { timeout: 20_000 })
      .toBeGreaterThan(5);
    expect(await lensOf(page)).toHaveProperty('constrain', true);
    const { left, right } = await leansOf(page);
    expect(Math.abs(left)).toBeLessThan(0.3);
    expect(Math.abs(right)).toBeLessThan(0.3);
    expect(await clearEdges(page)).toBe(0);
    // Put back, the photo is as straight as it was made by hand.
    await group.getByRole('button', { name: /^Reset perspective/i }).click();
    await expect.poll(() => keystone(page)).toBe(0);
    expect(
      (await canvas(page)).find(({ toolId }) => toolId === 'layer:transform')
        ?.values,
    ).toEqual(turn);
  });

  test(`two lines drawn along the walls stand them up, ${each.name}`, async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await openCase(page, each);
    await settle(page);
    const [left, right] = await wallsSeen(page);
    const group = await openGroup(page, 'Perspective');
    await group.getByRole('button', { name: 'Draw lines' }).click();
    await drawLine(page, ...left);
    await expect.poll(() => drawnLines(page)).toBe('1');
    await settle(page);
    // The first has turned the photo: the other wall is where it is now.
    const [, now] = await wallsSeen(page);
    await drawLine(page, ...(now ?? right));
    await expect.poll(() => drawnLines(page)).toBe('2');
    const leans = await leansOf(page);
    expect(Math.abs(leans.left)).toBeLessThan(0.3);
    expect(Math.abs(leans.right)).toBeLessThan(0.3);
    expect(await clearEdges(page)).toBe(0);
  });
}

test('lines are moved, taken away and undone one by one, and a fifth is not taken', async ({
  page,
}) => {
  await start(page);
  await openImage(page, buildingPhoto());
  const group = await openGroup(page, 'Perspective');
  await group.getByRole('button', { name: 'Draw lines' }).click();
  const count = () => drawnLines(page);
  for (const x of [0.2, 0.4, 0.6, 0.8]) {
    // Two presses draw one as well.
    await page.mouse.click(...(await onPhoto(page, [x, 0.2])));
    await page.mouse.click(...(await onPhoto(page, [x, 0.7])));
  }
  await expect.poll(count).toBe('4');
  await drawLine(page, [0.5, 0.2], [0.5, 0.8]);
  await expect(page.getByText('Four lines at most')).toBeVisible();
  expect(await count()).toBe('4');

  const end = page.locator('[data-line-end="0 b"]');
  const lens = await lensOf(page);
  await end.focus();
  for (let i = 0; i < 4; i++) await page.keyboard.press('Shift+ArrowRight');
  await expect
    .poll(async () => (await lensOf(page))?.rotate)
    .not.toBe(lens?.rotate);
  // Those four presses are one undo.
  await page.keyboard.press('ControlOrMeta+z');
  await expect
    .poll(async () => (await lensOf(page))?.guides)
    .toEqual(lens?.guides);
  await end.focus();
  await page.keyboard.press('Delete');
  await expect.poll(count).toBe('3');
  await group.getByRole('button', { name: 'Remove Line 1' }).click();
  await expect.poll(count).toBe('2');
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(count).toBe('3');
});

test('a photo with no walls stays as it is, and it says so', async ({
  page,
}) => {
  await start(page);
  await openImage(page, fisheyeSea().file);
  const group = await openGroup(page, 'Perspective');
  await group.getByRole('button', { name: 'Upright' }).click();
  await expect(group.getByText(/^No walls to go by were found/)).toBeVisible({
    timeout: 20_000,
  });
  expect(await canvas(page)).toEqual([]);
});

test('a horizon drawn on what a fisheye took comes out straight and level', async ({
  page,
}) => {
  await start(page);
  const { file, horizon } = fisheyeSea();
  await openImage(page, file);
  await addLayer(page, 'layer:wide-angle', { focal: 15 });
  const { layerRows, column } = ui(page);
  await layerRows
    .filter({ hasText: /wide angle/i })
    .first()
    .click();
  await column.getByRole('button', { name: 'Draw lines' }).click();
  // It is drawn on the picture the lens took: the horizon bowed.
  await expect(page.locator('[data-whole="drawn"]')).toBeVisible();
  await drawLine(page, [0.15, horizon(0.15)], [0.85, horizon(0.85)]);
  await expect(page.locator('[data-line-stage]')).toHaveAttribute(
    'data-lines',
    '1',
  );
  // The line runs as the lens bent it, on the horizon all along.
  const path = await page
    .locator('[data-line-stage] svg path')
    .first()
    .getAttribute('d');
  const places = [...(path ?? '').matchAll(/([\d.]+) ([\d.]+)/g)];
  expect(places).toHaveLength(17);
  for (const [, x, y] of places) {
    expect(Math.abs(Number(y) - horizon(Number(x) / 1200) * 800)).toBeLessThan(
      2,
    );
  }
  const out = await exported(page);
  const { width, height } = await decode(page, out);
  const heights: number[] = [];
  for (const x of [0.15, 0.3, 0.5, 0.7, 0.85]) {
    const { pixels } = await decode(
      page,
      out,
      Array.from({ length: height }, (_, y): XY => [x, (y + 0.5) / height]),
    );
    heights.push(pixels.findIndex(([r, , , a]) => a === 255 && r < 100));
  }
  expect(width).toBe(1200);
  expect(Math.max(...heights) - Math.min(...heights)).toBeLessThanOrEqual(2);
});
