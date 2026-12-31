import type { Page } from '@playwright/test';
import { addLayer, call, openImage, setValues } from '../engine/agent';
import { expect, pixelPng, test, ui } from '../fixtures';
import type { XY } from '../selection/area-draw';
import { apart, apartBy, idle, keepPicture } from '../selection/area-work';
import { openThings, THINGS_SIZE } from '../selection/find';
import { selectArea } from '../selection/selection';
import {
  drawn,
  mostApart,
  openPixels,
  openWall,
  press,
  retouched,
  SPOTS,
  setLine,
  shownAt,
  stroke,
  takeRetouch,
  WALL,
  wallAt,
} from './retouch';

/*
 * What a retouching tool works on (docs/build/items/S-30.md): the photo
 * under all its adjustments, one picture laid on it, or over all that shows;
 * and only inside what is selected.
 */

const aim = (page: Page) => ui(page).column.locator('[data-retouch-aim]');
const line = (page: Page) => ui(page).column.locator('[data-retouch-line]');
const kinds = async (page: Page) =>
  (await retouched(page)).map(({ kind }) => kind);

/** Chooses what the tool works on from its line. */
async function workOn(page: Page, name: RegExp) {
  await aim(page).click();
  await page.getByRole('menuitemradio', { name }).click();
  await expect(page.getByRole('menu')).toHaveCount(0);
}

/** A picture with a black spot in its middle laid on the wall: 300 × 200 of it, from [150, 300] on. */
async function laidPicture(page: Page) {
  const photoId = await openImage(page, {
    name: 'card.png',
    mimeType: 'image/png',
    buffer: pixelPng(300, 200, (x, y) =>
      (x - 150) ** 2 + (y - 100) ** 2 <= 64
        ? [0, 0, 0]
        : [200 + ((x * 5 + y * 3) % 13), 170, 60 + y / 8],
    ),
  });
  await openImage(page, {
    name: 'wall.png',
    mimeType: 'image/png',
    buffer: pixelPng(...WALL, wallAt),
  });
  const laid = (await addLayer(page, 'layer:image', {
    photos: [photoId],
    placement: {
      x: 150 / 900,
      y: 300 / 600,
      width: 300 / 900,
      height: 200 / 600,
      rotation: 0,
    },
  })) as { stepId: string; layerId: string };
  await idle(page);
  return laid;
}

test('a picture selected is worked on alone, its name said; moved, turned and made larger, it takes what was mended along', async ({
  page,
}) => {
  await page.goto('/');
  const { stepId } = await laidPicture(page);
  await call(page, 'select', { photoId: null, id: stepId, same: null });
  await keepPicture(page, 'before');
  await takeRetouch(page, 'heal');
  await expect(aim(page)).toHaveAttribute('data-retouch-aim', 'layer');
  await expect(line(page)).toContainText(/Only on “.+”/);
  await setLine(page, 'Brush size', 26);
  await press(page, WALL, [300, 400]);
  await drawn(page);
  await press(page, WALL, [200, 350]);
  await drawn(page);
  const [picture, heal, ...more] = await retouched(page);
  expect([picture.kind, heal.kind, more]).toEqual(['image', 'heal', []]);
  expect(heal.strokes).toHaveLength(2);
  await keepPicture(page, 'mended');
  expect(
    await apart(page, 'before', 'mended', [150, 300, 450, 500]),
  ).toMatchObject({ outside: 0 });
  const [mended] = await shownAt(page, WALL, [[300, 400]]);
  expect(Math.min(...mended)).toBeGreaterThan(40);
  expect(mended[0]).toBeGreaterThan(180);

  // Twice as large and a quarter turned: its middle is mended still, and the wall is as it was.
  await page.keyboard.press('v');
  await setValues(page, stepId, {
    placement: {
      x: 300 / 900,
      y: 50 / 600,
      width: 510 / 900,
      height: 340 / 600,
      rotation: 90,
    },
  });
  await idle(page);
  const [middle, wall] = await shownAt(page, WALL, [
    [555, 220],
    [200, 400],
  ]);
  expect(middle[0]).toBeGreaterThan(180);
  expect(mostApart([wall], [wallAt(200, 400)])).toBeLessThan(6);
});

test('with a text selected it is the photo, under every adjustment and the text; over all that shows is on top', async ({
  page,
}) => {
  await openWall(page);
  await addLayer(page, 'layer:adjust', { exposure: 0.2 });
  const text = (await addLayer(page, 'layer:text', { text: 'HELLO' })) as {
    stepId: string;
  };
  await call(page, 'select', { photoId: null, id: text.stepId, same: null });
  await idle(page);
  await takeRetouch(page, 'heal');
  await expect(aim(page)).toHaveAttribute('data-retouch-aim', 'photo');
  await setLine(page, 'Brush size', 24);
  await press(page, WALL, SPOTS[0]);
  await drawn(page);
  expect(await kinds(page)).toEqual(['heal', 'adjust', 'text']);
  await workOn(page, /^Over all that shows/);
  await expect(aim(page)).toHaveAttribute('data-retouch-aim', 'top');
  await press(page, WALL, SPOTS[1]);
  await drawn(page);
  expect(await kinds(page)).toEqual(['heal', 'adjust', 'text', 'heal']);
  const colors = await shownAt(page, WALL, [SPOTS[0], SPOTS[1]]);
  for (const color of colors) expect(Math.min(...color)).toBeGreaterThan(60);
});

/** Where a place of the picture shows, once its corners are elsewhere: the picture is 300 × 200. */
function onQuad(
  [x0, y0, x1, y1, x2, y2, x3, y3]: readonly number[],
  [px, py]: XY,
): XY {
  const [dx1, dx2, dx3] = [x1 - x2, x3 - x2, x0 - x1 + x2 - x3];
  const [dy1, dy2, dy3] = [y1 - y2, y3 - y2, y0 - y1 + y2 - y3];
  const den = dx1 * dy2 - dx2 * dy1;
  const g = (dx3 * dy2 - dx2 * dy3) / den;
  const h = (dx1 * dy3 - dx3 * dy1) / den;
  const [u, v] = [px / 300, py / 200];
  const w = g * u + h * v + 1;
  const x = ((x1 - x0 + g * x1) * u + (x3 - x0 + h * x3) * v + x0) / w;
  const y = ((y1 - y0 + g * y1) * u + (y3 - y0 + h * y3) * v + y0) / w;
  return [Math.round(x * 900), Math.round(y * 600)];
}

const QUADS = [
  [0.15, 0.4, 0.5, 0.48, 0.5, 0.8, 0.15, 0.9],
  [0.45, 0.2, 0.85, 0.1, 0.9, 0.75, 0.5, 0.6],
] as const;
/** The spot of the picture, in its own pixels. */
const MARK: XY = [150, 100];

for (const whole of [false, true]) {
  test(`${whole ? 'a layer bent as one' : 'a bent picture'} is mended where it is, and stays mended bent again and moved`, async ({
    page,
  }) => {
    await page.goto('/');
    const { stepId, layerId } = await laidPicture(page);
    const id = whole ? layerId : stepId;
    const bend = (corners: readonly number[]) =>
      call(page, 'reshape', {
        photoId: null,
        ids: [id],
        flip: null,
        skew: null,
        corners,
        warp: null,
      });
    const spot = async (at: XY) => {
      const [color] = await shownAt(page, WALL, [at]);
      return color;
    };
    await bend(QUADS[0]);
    await call(page, 'select', { photoId: null, id: stepId, same: null });
    await idle(page);
    const at = onQuad(QUADS[0], MARK);
    expect(Math.max(...(await spot(at)))).toBeLessThan(40);
    await keepPicture(page, 'before');
    await takeRetouch(page, 'heal');
    await expect(aim(page)).toHaveAttribute('data-retouch-aim', 'layer');
    await setLine(page, 'Brush size', 34);
    await press(page, WALL, at);
    await drawn(page);
    const mended = await spot(at);
    expect(mended[0]).toBeGreaterThan(180);
    await keepPicture(page, 'mended');
    // The wall round the picture is as it was.
    const xs = [0, 2, 4, 6].map((i) => QUADS[0][i] * 900);
    const ys = [1, 3, 5, 7].map((i) => QUADS[0][i] * 600);
    expect(
      await apart(page, 'before', 'mended', [
        Math.min(...xs) - 1,
        Math.min(...ys) - 1,
        Math.max(...xs) + 1,
        Math.max(...ys) + 1,
      ]),
    ).toMatchObject({ outside: 0 });

    await page.keyboard.press('v');
    await bend(QUADS[1]);
    await drawn(page);
    const moved = await spot(onQuad(QUADS[1], MARK));
    expect(moved[0]).toBeGreaterThan(180);
    expect(Math.min(...moved)).toBeGreaterThan(40);
    await call(page, 'transform', {
      photoId: null,
      ids: [id],
      to: null,
      by: [-0.3, 0.1],
      scale: null,
      rotate: null,
    });
    await drawn(page);
    const [x, y] = onQuad(QUADS[1], MARK);
    const gone = await spot([x - 270, y + 60]);
    expect(gone[0]).toBeGreaterThan(180);
    expect(Math.min(...gone)).toBeGreaterThan(40);
  });
}

test('a locked picture says why, and nothing is painted', async ({ page }) => {
  await page.goto('/');
  const { stepId, layerId } = await laidPicture(page);
  const layer = (action: string) =>
    call(page, 'layer', {
      photoId: null,
      id: layerId,
      action,
      with: null,
      name: null,
    });
  const held = ui(page).column.locator('[data-retouch-held]');
  const nothing = async (why: string) => {
    await call(page, 'select', { photoId: null, id: stepId, same: null });
    await takeRetouch(page, 'heal');
    await workOn(page, /^(?!Auto|Photo|Over all)/);
    await expect(held).toHaveAttribute('data-retouch-held', why);
    const before = JSON.stringify(await retouched(page));
    await press(page, WALL, [300, 400]);
    await expect(page.getByText('Nothing is painted').first()).toBeVisible();
    expect(JSON.stringify(await retouched(page))).toBe(before);
    await page.keyboard.press('v');
  };
  await layer('lock');
  await nothing('locked');
});

test('inside what is selected alone, to the byte; three pressed at once on a subject all go in; let out, it is painted past it', async ({
  page,
}) => {
  const { runs } = await openThings(page, { items: ['cutout', 'erase'] });
  await keepPicture(page, 'before');
  await selectArea(page, { kind: 'subject' });
  await takeRetouch(page, 'dodge');
  await setLine(page, 'Brush size', 60);
  await setLine(page, 'Strength', 60);
  await setLine(page, 'Softness', 0);
  // The person's left edge: the brush goes past it.
  for (const y of [120, 200, 300]) await press(page, THINGS_SIZE, [62, y]);
  await expect
    .poll(async () =>
      (await retouched(page)).reduce(
        (sum, each) => sum + each.strokes.length,
        0,
      ),
    )
    .toBe(3);
  await drawn(page);
  await keepPicture(page, 'inside');
  const inside = await apartBy(page, 'before', 'inside');
  expect(inside.count).toBeGreaterThan(500);
  expect(inside.outside).toBe(0);
  expect(runs.subject).toBe(1);

  await ui(page).column.locator('[data-retouch-inside]').click();
  // The ball, that isn't selected.
  await press(page, THINGS_SIZE, [440, 280]);
  await drawn(page);
  await keepPicture(page, 'past');
  expect((await apartBy(page, 'inside', 'past')).outside).toBeGreaterThan(500);
  // What was painted stays as the selection goes.
  await call(page, 'selection', {
    photoId: null,
    action: 'deselect',
    ids: null,
    amount: null,
    color: null,
    refine: null,
  });
  await idle(page);
  await keepPicture(page, 'after');
  expect(await apart(page, 'past', 'after')).toMatchObject({ count: 0 });
});

test('the row of a healing pressed in the list, its marks are there without a tool, and where it copies from is moved', async ({
  page,
}) => {
  await openPixels(page, WALL, wallAt);
  await takeRetouch(page, 'heal');
  await setLine(page, 'Brush size', 24);
  for (const spot of SPOTS.slice(0, 2)) await press(page, WALL, spot);
  await drawn(page);
  await page.keyboard.press('v');
  await ui(page).layerRows.filter({ hasText: 'Photo' }).first().click();
  await expect(page.locator('[data-stroke-dot]')).toHaveCount(0);
  await ui(page)
    .layerRows.filter({ hasText: /heal/i })
    .getByRole('button')
    .first()
    .click();
  const marks = page.locator('[data-stroke-marks] button');
  await expect(marks).toHaveCount(2);
  await marks.first().click();
  const source = page.locator('[data-stroke-source]');
  await expect(source).toBeVisible();
  const from = async () => (await retouched(page))[0].strokes[0].from;
  const before = await from();
  const at = await source.boundingBox();
  if (!at) throw new Error('no source');
  await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
  await page.mouse.down();
  await page.mouse.move(at.x + 50, at.y + 30, { steps: 5 });
  await page.mouse.up();
  await expect
    .poll(async () => (await from())?.x ?? 0)
    .toBeGreaterThan((before?.x ?? 0) + 0.02);
  // Not a stroke more: no tool paints.
  expect((await retouched(page))[0].strokes).toHaveLength(2);
  await stroke(page, WALL, [
    [500, 500],
    [600, 520],
  ]);
  expect((await retouched(page))[0].strokes).toHaveLength(2);
});
