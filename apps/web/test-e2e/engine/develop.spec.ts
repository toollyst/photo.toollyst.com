import type { Page } from '@playwright/test';

import { expect, pixelPng, stubCutoutModel, test } from '../fixtures';
import {
  addLayer,
  type Color,
  call,
  colorsAt,
  exported,
  openImage,
  type Point,
  photoOf,
  photos,
  refused,
  setValues,
  standInLibRaw,
  start,
} from './agent';

/*
 * A photo's own light and color, as an agent sets them: Auto and the white
 * balance dropper, on a photo and on a camera RAW (LibRaw is a stand-in),
 * and a RAW's camera data, which stays with its photo.
 */

const [W, H] = [120, 80];
/** Where the card is that should be gray: inside [0.2–0.35] × [0.25–0.5] of the photo. */
const inCard = (x: number, y: number) =>
  x >= W * 0.2 && x < W * 0.35 && y >= H * 0.25 && y < H * 0.5;

/** A colorful scene with a warm card, no two places alike. */
const scene = (x: number, y: number): [number, number, number] =>
  inCard(x, y) ? [150, 138, 124] : [40 + x, 200 - 2 * y, 60 + ((x * 3) % 90)];

/** The same as a sensor's light (0–1): the card at a tenth, a few pixels full. */
const light = (x: number, y: number): [number, number, number] =>
  inCard(x, y)
    ? [0.12, 0.1, 0.07]
    : x > W - 3 && y < 3
      ? [1, 1, 1]
      : [0.02 + x / 900, 0.16 - y / 700, 0.03 + ((x * 3) % 90) / 900];

const RAW = {
  name: 'scene.arw',
  mimeType: 'image/x-raw',
  buffer: Buffer.from('not really a raw'),
};
const values16 = (of: typeof light) =>
  Array.from({ length: W * H }, (_, i) =>
    of(i % W, Math.floor(i / W)).map((v) => Math.round(v * 65535)),
  ).flat();

const spread = (color: Color) => Math.max(...color) - Math.min(...color);

/** The middle (0–1) of the largest patch of `color` in the finished picture. */
async function placeOf(page: Page, color: Color): Promise<Point> {
  const file = await exported(page);
  return page.evaluate(
    async ({ data, type, color }) => {
      const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
      const picture = await createImageBitmap(new Blob([bytes], { type }));
      const { width, height } = picture;
      const canvas = new OffscreenCanvas(width, height);
      const context = canvas.getContext('2d');
      if (!context) throw new Error('no canvas');
      context.drawImage(picture, 0, 0);
      const pixels = context.getImageData(0, 0, width, height).data;
      let [x, y, count] = [0, 0, 0];
      for (let i = 0; i < width * height; i++) {
        if (!color.every((v, c) => Math.abs(pixels[i * 4 + c] - v) < 4)) {
          continue;
        }
        x += (i % width) + 0.5;
        y += Math.floor(i / width) + 0.5;
        count++;
      }
      if (!count) throw new Error(`no ${color} in the picture`);
      return [x / count / width, y / count / height] as [number, number];
    },
    { data: file.base64, type: file.mimeType, color: color.slice(0, 3) },
  );
}

const pick = (page: Page, [x, y]: Point) =>
  call(page, 'pick_white_balance', { photoId: null, at: { x, y } });

type Line = { toolId: string; values?: Record<string, unknown> };
/** The photo's steps on no layer, in order: its canvas's, then its own. */
async function stepsOf(page: Page, photoId?: string): Promise<Line[]> {
  const { canvas = [], layers } = (await photoOf(
    page,
    photoId ?? null,
    'layers',
  )) as { canvas?: Line[]; layers: Line[] };
  return [...canvas, ...layers];
}

/** The values of the photo's step of a tool that differ from its layer's; undefined without one. */
async function valuesOf(page: Page, tool: string, photoId?: string) {
  const step = (await stepsOf(page, photoId)).find(
    (each) => each.toolId === tool,
  );
  return step && { ...step.values };
}

test('the white balance dropper reads the photo where it is pointed, cropped, turned and under a shape', async ({
  page,
}) => {
  await start(page);
  await openImage(page, {
    name: 'room.png',
    mimeType: 'image/png',
    buffer: pixelPng(W, H, scene),
  });
  const card: Color = [150, 138, 124];
  await addLayer(page, 'layer:crop', {
    area: { x: 0.1, y: 0.1, width: 0.6, height: 0.7 },
  });
  const cropped = await placeOf(page, card);
  expect(cropped[0]).toBeCloseTo((0.275 - 0.1) / 0.6, 1);
  const at = await pick(page, cropped);
  expect(at.temperature).toBeLessThan(-25);
  const [gray] = await colorsAt(page, [cropped]);
  expect(spread(gray)).toBeLessThanOrEqual(3);
  await call(page, 'undo', { photoId: null, redo: false });

  for (const turn of [{ rotate: 90 }, { angle: 7 }]) {
    const { stepId } = await addLayer(page, 'layer:transform', turn);
    const place = await placeOf(page, card);
    const picked = await pick(page, place);
    // The same card: the same white balance, but for a turned pixel's rounding.
    expect(
      Math.abs(Number(picked.temperature) - Number(at.temperature)),
    ).toBeLessThanOrEqual(2);
    const [turned] = await colorsAt(page, [place]);
    expect(spread(turned)).toBeLessThanOrEqual(3);
    await call(page, 'undo', { photoId: null, redo: false });
    await call(page, 'remove', { photoId: null, id: stepId });
  }

  // Contrast and a profile over it, and a red shape on top of the place.
  await addLayer(page, 'layer:adjust', { contrast: 30, profile: 'vivid' });
  const { stepId } = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff0000',
    placement: { x: 0, y: 0, width: 1, height: 1, rotation: 0 },
  });
  await pick(page, cropped);
  await call(page, 'set_hidden', { photoId: null, id: stepId, hidden: true });
  const [through] = await colorsAt(page, [cropped]);
  expect(spread(through)).toBeLessThanOrEqual(3);
  expect(await valuesOf(page, 'layer:adjust')).toMatchObject({
    contrast: 30,
    profile: 'vivid',
  });
});

test('a place clipped, clear or black gives no white balance, and past the sliders it says so', async ({
  page,
}) => {
  await stubCutoutModel(page);
  await start(page);
  const at = (x: number): Point => [x, 0.5];
  await openImage(page, {
    name: 'strips.png',
    mimeType: 'image/png',
    // A clipped, a black, a candle's and a warm strip.
    buffer: pixelPng(200, 40, (x) =>
      x < 50
        ? [255, 240, 200]
        : x < 100
          ? [5, 4, 3]
          : x < 150
            ? [240, 170, 70]
            : [150, 134, 112],
    ),
  });
  const refuse = (x: number) =>
    refused(page, 'pick_white_balance', {
      photoId: null,
      at: { x: at(x)[0], y: at(x)[1] },
    });
  expect(await refuse(0.12)).toContain('clipped');
  expect(await refuse(0.37)).toContain('too dark');
  expect(await valuesOf(page, 'layer:adjust')).toBeUndefined();
  expect(await pick(page, at(0.62))).toMatchObject({
    temperature: -100,
    short: true,
  });
  // The cutout keeps the left half: the right one is no photo any more.
  await addLayer(page, 'layer:cutout', { background: 'transparent' });
  expect(await refuse(0.87)).toContain('Nothing of the photo');
});

test('on a RAW the dropper, Auto and a straightened horizon work from its camera data', async ({
  page,
}) => {
  await standInLibRaw(page, W, H, values16(light));
  await start(page);
  await openImage(page, RAW);
  await addLayer(page, 'layer:raw', { exposure: -0.5 });
  await addLayer(page, 'layer:adjust', { contrast: 30, temperature: 20 });
  await addLayer(page, 'layer:crop', {
    area: { x: 0.1, y: 0.1, width: 0.6, height: 0.7 },
  });
  const place: Point = [(0.275 - 0.1) / 0.6, (0.375 - 0.1) / 0.7];
  await pick(page, place);
  const [gray] = await colorsAt(page, [place]);
  expect(spread(gray)).toBeLessThanOrEqual(3);
  // On its camera data; the one left in Adjust went back.
  const raw = await valuesOf(page, 'layer:raw');
  expect(raw).toMatchObject({ exposure: -0.5 });
  expect(Number(raw?.temperature)).toBeLessThan(-40);
  const adjust = await valuesOf(page, 'layer:adjust');
  expect(adjust).toMatchObject({ contrast: 30 });
  expect(adjust?.temperature ?? 0).toBe(0);

  const auto = async () =>
    (
      (await call(page, 'copy_to_all_photos', {
        photoId: null,
        action: 'auto',
      })) as { photos: { set: Record<string, number>; exposureIn?: string }[] }
    ).photos[0];
  const first = await auto();
  expect(first.exposureIn).toContain('stops');
  expect(await valuesOf(page, 'layer:raw')).toMatchObject({
    exposure: first.set.exposure,
    temperature: first.set.temperature,
    tint: first.set.tint,
  });
  expect((await auto()).set).toEqual(first.set);

  // Straightened after it was developed: the picture turned, not squeezed.
  await call(page, 'straighten', {
    photoId: null,
    from: { x: 0, y: 0.5 },
    to: { x: 1, y: 0.56 },
  });
  expect((await stepsOf(page))[0].toolId).toBe('layer:raw');
});

test('a RAW turned, flipped or straightened after it was developed is the one turned first', async ({
  page,
}) => {
  await standInLibRaw(page, W, H, values16(light));
  await start(page);
  for (const turn of [{ rotate: 90 }, { flipH: true }, { angle: 7 }]) {
    const pictures: string[] = [];
    for (const turnedFirst of [true, false]) {
      await openImage(page, RAW);
      const make = [
        () => addLayer(page, 'layer:transform', turn),
        () => addLayer(page, 'layer:raw', { exposure: -1, temperature: 20 }),
      ];
      if (!turnedFirst) make.reverse();
      for (const each of make) await each();
      expect((await stepsOf(page)).map(({ toolId }) => toolId)).toEqual([
        'layer:raw',
        'layer:transform',
      ]);
      pictures.push((await exported(page)).base64);
    }
    expect(pictures[1], JSON.stringify(turn)).toBe(pictures[0]);
  }
});

test('a RAW’s camera data stays with it when settings go between it and a JPEG', async ({
  page,
}) => {
  await standInLibRaw(page, W, H, values16(light));
  await start(page);
  const raw = await openImage(page, RAW);
  await addLayer(page, 'layer:raw', { exposure: -1 }, null, raw);
  await addLayer(page, 'layer:adjust', { contrast: 20 }, null, raw);
  const other = await openImage(page, {
    name: 'other.png',
    mimeType: 'image/png',
    buffer: pixelPng(W, H, scene),
  });
  const before = await colorsAt(page, [[0.8, 0.8]], other);
  const copied = await call(page, 'copy_to_all_photos', { photoId: raw });
  expect(copied.notCopied).toEqual(['exposure']);
  expect(await valuesOf(page, 'layer:raw', other)).toBeUndefined();
  expect(await valuesOf(page, 'layer:adjust', other)).toMatchObject({
    contrast: 20,
  });
  // Its own picture still, only with more contrast.
  const [now] = await colorsAt(page, [[0.8, 0.8]], other);
  expect(
    now.map((v, i) => Math.sign(v - 128) * Math.sign(before[0][i] - 128)),
  ).not.toContain(-1);
  await call(page, 'copy_to_all_photos', { photoId: other });
  expect(await valuesOf(page, 'layer:raw', raw)).toMatchObject({
    exposure: -1,
  });
  expect(await photos(page)).toHaveLength(2);
});

test('Auto measures a photo cut out by what is left of it, and runs no model again', async ({
  page,
}) => {
  // Each run of the model holds its thread, and says when it starts.
  await stubCutoutModel(page, { hold: 20 });
  let runs = 0;
  page.context().on('request', (request) => {
    if (request.url().endsWith('/started')) runs++;
  });
  await start(page);
  // The left half dim, the right half (the cutout takes it away) bright.
  const jpeg = await page.evaluate(async () => {
    const canvas = new OffscreenCanvas(1200, 800);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('no canvas');
    for (let x = 0; x < 1200; x += 40) {
      const v = x < 600 ? 40 + x / 12 : 235;
      context.fillStyle = `rgb(${v},${v},${v})`;
      context.fillRect(x, 0, 40, 800);
    }
    const blob = await canvas.convertToBlob({ type: 'image/jpeg' });
    let text = '';
    for (const byte of new Uint8Array(await blob.arrayBuffer())) {
      text += String.fromCharCode(byte);
    }
    return btoa(text);
  });
  const photoId = await openImage(page, {
    name: 'dim.jpg',
    mimeType: 'image/jpeg',
    buffer: Buffer.from(jpeg, 'base64'),
  });
  const auto = async () =>
    (
      (await call(page, 'copy_to_all_photos', {
        photoId,
        action: 'auto',
        only: ['tone'],
      })) as { photos: { set: Record<string, number> }[] }
    ).photos[0].set;
  const whole = await auto();
  await call(page, 'undo', { photoId, redo: false });
  const { stepId } = await addLayer(page, 'layer:cutout', {
    background: 'color',
    color: '#ffffff',
  });
  await exported(page);
  const ran = runs;
  expect(ran).toBeGreaterThan(0);
  const cut = await auto();
  expect(runs).toBe(ran);
  // Dim alone: brighter than with the white half, whatever is behind it.
  expect(cut.exposure).toBeGreaterThan(whole.exposure + 10);
  await call(page, 'undo', { photoId, redo: false });
  await setValues(page, stepId as string, { background: 'transparent' });
  await exported(page);
  const clear = await auto();
  expect(Math.abs(clear.exposure - cut.exposure)).toBeLessThanOrEqual(1);
});
