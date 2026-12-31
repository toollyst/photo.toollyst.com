import type { Page } from '@playwright/test';

import { addLayer, box, call, openImage, photos } from '../engine/agent';

import { expect, pixelPng, test, ui } from '../fixtures';
import {
  brushShare,
  brushSize,
  keepHeldMask,
  overAt,
  overThere,
  parts,
  rested,
  rub,
  takeMask,
  way,
} from '../masks/mask';
import {
  drawn,
  openPixels,
  type Rgb,
  retouched,
  setLine,
  shownAt,
  stroke,
} from '../retouch/retouch';
import type { XY } from '../selection/area-draw';
import { apart, keepPicture } from '../selection/area-work';
import { keepShown, liveLook, shownApart, takeBrush } from './brush';

/*
 * A brush that reaches only what is like the color under its middle
 * (docs/build/items/N-15.md): the Brush's, and a mask's.
 */

const SIZE: XY = [600, 400];
/** Where the sky ends: a wavy line. */
const edge = (x: number) => 200 + 14 * Math.sin(x / 17);
const land = (x: number, y: number): Rgb =>
  y < edge(x)
    ? [120 + ((x * 7 + y * 3) % 9), 170, 225]
    : [110, 100 + ((x * 5 + y * 11) % 12), 50];

/** Along the sky, the brush's lower part past where it ends. */
const WAY: XY[] = [
  [120, 160],
  [300, 170],
  [480, 155],
];
/** In the sky and on the land under it, all under the brush. */
const SKY: XY = [300, 180];
const LAND: XY = [300, 226];

const like = (page: Page) =>
  ui(page).column.getByRole('switch', { name: 'Only like colors' });

test('paint stops where the color changes, under the hand as on the photo, and an agent’s same stroke is the same', async ({
  page,
}) => {
  await openPixels(page, SIZE, land, 'land.png');
  await takeBrush(page);
  await setLine(page, 'Brush size', 130);
  await setLine(page, 'Softness', 0);
  await setLine(page, 'Steady hand', 0);
  await like(page).click();
  await expect(ui(page).column.locator('[data-like="on"]')).toBeVisible();
  // What is under the paint is drawn before the first stroke.
  await page.waitForTimeout(600);
  const [sky, ground] = await shownAt(page, SIZE, [SKY, LAND]);
  await page.addStyleTag({ content: '[data-brush-ring]{display:none}' });
  await stroke(page, SIZE, WAY, { hold: true, steps: 16 });
  expect(await liveLook(page)).toBe('paint');
  await page.waitForTimeout(300);
  await keepShown(page, 'live', SIZE, [60, 80, 540, 300]);
  await page.mouse.up();
  await page.mouse.move(2, 2);
  await drawn(page);
  await keepShown(page, 'after', SIZE, [60, 80, 540, 300]);
  const off = await shownApart(page, 'live', 'after');
  expect(off.many, JSON.stringify(off)).toBeLessThan(0.01);
  const [painted, bare] = await shownAt(page, SIZE, [SKY, LAND]);
  expect(painted).not.toEqual(sky);
  expect(bare).toEqual(ground);

  const [{ strokes }] = await retouched(page);
  expect(strokes[0]).toMatchObject({ autoMask: 25 });
  await keepPicture(page, 'by hand');

  // A second over the first: what is compared is the photo, not the paint.
  await stroke(page, SIZE, WAY, { steps: 16 });
  await drawn(page);
  expect((await shownAt(page, SIZE, [LAND]))[0]).toEqual(ground);
  await page.keyboard.press('ControlOrMeta+z');
  await page.keyboard.press('ControlOrMeta+z');
  await drawn(page);
  await addLayer(page, 'layer:paint', { strokes });
  await rested(page);
  await keepPicture(page, 'by an agent');
  expect(await apart(page, 'by hand', 'by an agent')).toMatchObject({
    count: 0,
  });
});

test('how near a color is, only what is joined, and only what it began on', async ({
  page,
}) => {
  // Two blues, a band of ground between them, and a paler blue at the right.
  const stripes = (x: number, y: number): Rgb =>
    y > 180 && y < 220
      ? [110, 100, 50]
      : x > 400
        ? [160, 190, 225]
        : [120, 170, 225];
  await openPixels(page, SIZE, stripes, 'stripes.png');
  await takeBrush(page);
  await setLine(page, 'Brush size', 240);
  await setLine(page, 'Softness', 0);
  await setLine(page, 'Steady hand', 0);
  await like(page).click();
  const across: XY[] = [
    [200, 130],
    [520, 130],
  ];
  const spots: XY[] = [
    [200, 130],
    [200, 200],
    [200, 235],
    [520, 130],
  ];
  const before = await shownAt(page, SIZE, spots);
  const which = async () => {
    await stroke(page, SIZE, across, { steps: 12 });
    await page.mouse.move(2, 2);
    await drawn(page);
    const after = await shownAt(page, SIZE, spots);
    await page.keyboard.press('ControlOrMeta+z');
    await drawn(page);
    return after.map((color, i) => String(color) !== String(before[i]));
  };
  // The blue past the band is as like it as the one it is on.
  expect(await which()).toEqual([true, false, true, true]);
  const { column } = ui(page);
  await column.getByRole('switch', { name: 'Only what is joined' }).click();
  expect(await which()).toEqual([true, false, false, true]);
  await column
    .getByRole('switch', { name: 'Only like where it began' })
    .click();
  await setLine(page, 'Tolerance', 12);
  expect(await which()).toEqual([true, false, false, false]);
});

test('a mask’s brush too: what it covers stops at the edge while it is painted, and is what the layer shows', async ({
  page,
}) => {
  await openPixels(page, SIZE, land, 'land.png');
  const [sky, ground] = await shownAt(page, SIZE, [SKY, LAND]);
  await addLayer(page, 'layer:adjust', { exposure: -60 });
  await rested(page);
  await takeMask(page);
  await way(page, 'show').click();
  await brushSize(page, 130);
  await brushShare(page, 'Softness', 0);
  await like(page).click();
  await page.waitForTimeout(800);
  await stroke(page, SIZE, WAY, { hold: true, steps: 16 });
  await overThere(page);
  await expect
    .poll(async () => {
      const [on, off] = (await overAt(page, SIZE, [SKY, LAND])) ?? [];
      return [on?.[3] > 60, off?.[3] ?? null];
    })
    .toEqual([true, 0]);
  await page.mouse.up();
  await page.mouse.move(2, 2);
  await rested(page);
  await expect(parts(page)).toHaveCount(1);
  await page.keyboard.press('Escape');
  await rested(page);
  const [darker, same] = await shownAt(page, SIZE, [SKY, LAND]);
  expect(darker[1]).toBeLessThan(sky[1] - 20);
  expect(same).toEqual(ground);
});

test('on a mask of a color, it is the photo under it that is compared', async ({
  page,
}) => {
  await openPixels(page, SIZE, land, 'land.png');
  const [, ground] = await shownAt(page, SIZE, [SKY, LAND]);
  const plain = (await addLayer(page, 'layer:fill', {
    color: '#808080',
  })) as { stepId: string };
  const hide = (hidden: boolean) =>
    call(page, 'set_hidden', { photoId: null, id: plain.stepId, hidden });
  await hide(true);
  const { stepId } = (await addLayer(page, 'layer:fill', {
    color: '#d02020',
  })) as { stepId: string };
  await rested(page);
  await takeMask(page);
  await way(page, 'show').click();
  await brushSize(page, 130);
  await like(page).click();
  await page.waitForTimeout(800);
  await rub(page, SIZE, WAY);
  await rested(page);
  // Made the selection, it is as the layer shows.
  await keepHeldMask(page, 'selected');
  const selected = await page.evaluate(
    ({ spots, width }) => {
      const host = window as unknown as { __masks: Record<string, Uint8Array> };
      return spots.map(([x, y]) => host.__masks.selected[y * width + x]);
    },
    { spots: [SKY, LAND], width: SIZE[0] },
  );
  expect(selected).toEqual([255, 0]);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await rested(page);
  const [red, same] = await shownAt(page, SIZE, [SKY, LAND]);
  expect(red[0] - red[2]).toBeGreaterThan(100);
  expect(same).toEqual(ground);
  // All of one color under it, there is nowhere to stop.
  await hide(false);
  await rested(page);
  expect((await shownAt(page, SIZE, [LAND]))[0][0]).toBeGreaterThan(180);
  await hide(true);
  await rested(page);
  expect((await shownAt(page, SIZE, [LAND]))[0]).toEqual(ground);

  const { values } = (await call(page, 'get_photo', {
    photoId: null,
    detail: stepId,
  })) as { values: Record<string, unknown> };
  expect(JSON.stringify(values)).toContain('"autoMaskUnder":true');
  await keepPicture(page, 'by hand');
  await call(page, 'set_values', {
    photoId: null,
    stepId,
    values: null,
    props: { 'layer.maskSelection': null, 'layer.mask': 'none' },
  });
  await call(page, 'set_values', {
    photoId: null,
    stepId,
    values: null,
    props: {
      'layer.mask': values.mask,
      ...(values.mask === 'brush'
        ? { 'layer.maskStrokes': values.maskStrokes }
        : { 'layer.maskSelection': values.maskSelection }),
    },
  });
  await rested(page);
  await keepPicture(page, 'by an agent');
  expect(await apart(page, 'by hand', 'by an agent')).toMatchObject({
    count: 0,
  });
});

test('on a picture’s own mask its own colors are compared: the cover stops where they change, whatever is under it', async ({
  page,
}) => {
  await openPixels(page, SIZE, () => [90, 90, 90], 'under.png');
  const [{ photoId }] = await photos(page);
  const other = await openImage(page, {
    name: 'land.png',
    mimeType: 'image/png',
    buffer: pixelPng(...SIZE, land),
  });
  await call(page, 'show', { what: 'photo', photoId });
  await addLayer(page, 'layer:image', {
    photos: [other],
    fit: 'stretch',
    placement: box(0, 0, 1, 1),
  });
  await rested(page);
  const [, ground] = await shownAt(page, SIZE, [SKY, LAND]);
  await takeMask(page);
  await way(page, 'hide').click();
  await brushSize(page, 130);
  await brushShare(page, 'Softness', 0);
  await like(page).click();
  await page.waitForTimeout(800);
  await rub(page, SIZE, WAY);
  await rested(page);
  // The mask by itself, drawn by the one who draws the photo.
  await page.locator('[data-mask-alone]:not([inert] *)').click();
  await overThere(page);
  await expect
    .poll(async () =>
      ((await overAt(page, SIZE, [SKY, LAND])) ?? []).map(([gray]) => gray),
    )
    .toEqual([0, 255]);
  await page.keyboard.press('Escape');
  await rested(page);
  expect(await shownAt(page, SIZE, [SKY, LAND])).toEqual([
    [90, 90, 90],
    ground,
  ]);
});
