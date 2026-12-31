import type { Page } from '@playwright/test';

import { expect, pixelPng, test } from '../../fixtures';
import {
  addLayer,
  box,
  call,
  colorsAt,
  launchFile,
  openImage,
  output,
  setValues,
  standInLaunchQueue,
  start,
} from '../agent';
import { ASIS, apart, keep, looked } from '../areas/looked';
import { idle, isSaved, reopened, savedProject } from '../models/kept';
import { keptText, openFromDisk } from './on-disk';

/*
 * What is set stays what it was however small the photo is cropped, and is
 * there again when the crop goes (docs/build/items/S-28.md). That every
 * value is, `packages/doc/test/canvas/crop-kept.test.ts` says; here the pictures.
 */

const [WIDE, HIGH] = [1200, 800];
/** What the crops leave: 180 × 120 from (480, 320), 15% of each side. */
const LEFT = box(0.4, 0.4, 0.15, 0.15);
const [ACROSS, DOWN] = [480, 320];

/** Soft waves of three colors: all of it tells where it is. */
const waves = {
  name: 'waves.png',
  mimeType: 'image/png',
  buffer: pixelPng(WIDE, HIGH, (x, y) => [
    Math.round(118 + 90 * Math.sin(x / 23 + y / 61)),
    Math.round(118 + 90 * Math.sin(x / 47 - y / 19)),
    Math.round(118 + 90 * Math.cos((x + y) / 37)),
  ]),
};

const crop = async (page: Page, area = LEFT) =>
  (await addLayer(page, 'layer:crop', { area, aspect: 'free' }))
    .stepId as string;

const remove = (page: Page, id: string) =>
  call(page, 'remove', { photoId: null, id });

/** The most the cropped photo differs from the part of it kept as `whole`. */
const offWhole = async (page: Page, edge = 0) =>
  (await apart(page, 'whole', { ...ASIS, e: ACROSS, f: DOWN }, edge)).most;

/** The most the photo differs from what was kept as `whole`, all of it. */
const offItself = async (page: Page) =>
  (await apart(page, 'whole', ASIS, 0)).most;

test('a mosaic over a face stays on it when the photo is cropped elsewhere, and is there when the crop goes', async ({
  page,
}) => {
  await start(page);
  await openImage(page, waves);
  await keep(page, 'plain');
  const area = box(0.05, 0.05, 0.2, 0.2);
  await addLayer(page, 'layer:pixelate', { size: 4, scope: 'inside', area });
  await keep(page, 'whole');

  // None of it on what is left.
  const cropped = await crop(page);
  const plain = { ...ASIS, e: ACROSS, f: DOWN };
  expect((await apart(page, 'plain', plain, 0)).most).toBe(0);

  // Pulled over a part of the frame: that part, and no more.
  await setValues(page, cropped, { area: box(0.2, 0.2, 0.3, 0.3) });
  const changed = await looked(
    page,
    ({ data, width, height }, { dx, dy }) => {
      const { plain } = (
        globalThis as unknown as {
          kept: Record<string, { data: Uint8ClampedArray; width: number }>;
        }
      ).kept;
      let [right, bottom, count] = [-1, -1, 0];
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const at = (y * width + x) * 4;
          const was = ((y + dy) * plain.width + x + dx) * 4;
          if (data[at] === plain.data[was]) continue;
          right = Math.max(right, x);
          bottom = Math.max(bottom, y);
          count++;
        }
      }
      return { right, bottom, count };
    },
    { dx: 240, dy: 160 },
  );
  // The frame ends at (300, 200) of the photo: 60 × 40 of it is left.
  expect(changed.right).toBeLessThan(60);
  expect(changed.right).toBeGreaterThan(50);
  expect(changed.bottom).toBeLessThan(40);
  expect(changed.bottom).toBeGreaterThan(30);
  expect(changed.count).toBeGreaterThan(60 * 40 * 0.8);

  await remove(page, cropped);
  expect(await offItself(page)).toBe(0);
});

const AROUND = { x: 0.42, y: 0.42, width: 0.1, height: 0.1, rotation: 0 };
const SMALL = { x: 0.45, y: 0.45, width: 0.05, height: 0.05, rotation: 0 };

/**
 * Lengths larger on what is left than any they are given (their most, in
 * brackets), or that no crop told before: what is left is the part it was.
 * `off`: how far a channel may be, where an edge falls between pixels.
 */
const LENGTHS: Record<
  string,
  { kind: string; values: Record<string, unknown>; off?: number; edge?: number }
> = {
  'a stroke (100%)': {
    kind: 'shape',
    values: { placement: AROUND, strokeWidth: 60 },
  },
  'the strokes and offsets of a shape’s look (100%)': {
    kind: 'shape',
    values: {
      placement: AROUND,
      appearance: [
        { type: 'stroke', color: '#0000ff', width: 30, dashes: [20, 17] },
        { type: 'fill', color: '#ff0000', behind: true, x: 16, y: 18 },
        {
          type: 'stroke',
          color: '#00ff00',
          width: 16,
          effects: [{ type: 'offset', amount: 20 }],
        },
      ],
    },
  },
  'a pattern filling a shape (100%)': {
    kind: 'shape',
    values: { placement: AROUND, fillStyle: 'pattern', fillPatternSize: 43 },
  },
  'a pattern': { kind: 'pattern', values: { size: 20 } },
  'a line of a dimension (10%)': {
    kind: 'dimension',
    values: { lineWidth: 3, endSize: 6, fontSize: 5 },
  },
  'how sharp a tilt-shift is, and how it fades (200%)': {
    kind: 'blur',
    values: { method: 'tilt-shift', radius: 0.4, focus: 49, fade: 52 },
    off: 2,
  },
  'the soft edge of an area (100%)': {
    kind: 'blur',
    values: {
      radius: 2,
      scope: 'inside',
      shape: 'ellipse',
      area: box(0.42, 0.42, 0.1, 0.1),
      feather: 25,
    },
    off: 3,
    edge: 20,
  },
  'the width of a pencil (3%)': {
    kind: 'sketch',
    values: { detail: 1 },
    off: 4,
    edge: 30,
  },
};

for (const [name, { kind, values, off = 1, edge }] of Object.entries(LENGTHS)) {
  test(`${name}: cropped small, as many pixels as it was`, async ({ page }) => {
    await start(page);
    await openImage(page, waves);
    await addLayer(page, `layer:${kind}`, values);
    await keep(page, 'whole');
    const cropped = await crop(page);
    const { width, height } = await output(page);
    expect([width, height]).toEqual([180, 120]);
    expect(await offWhole(page, edge)).toBeLessThanOrEqual(off);
    await remove(page, cropped);
    expect(await offItself(page)).toBe(0);
  });
}

test('a border: cropped small, as wide as it was', async ({ page }) => {
  await start(page);
  await openImage(page, waves);
  // 80 px round it, and 160 more under it.
  await addLayer(page, 'layer:border', { size: 10, bottom: 20 });
  const sizeOf = async () => {
    const { width, height } = await output(page);
    return [width, height];
  };
  expect(await sizeOf()).toEqual([WIDE + 160, HIGH + 160 + 160]);
  const cropped = await crop(page);
  expect(await sizeOf()).toEqual([180 + 160, 120 + 160 + 160]);
  await remove(page, cropped);
  expect(await sizeOf()).toEqual([WIDE + 160, HIGH + 160 + 160]);
});

/** A layer's effects, each larger on what is left than it may be given (10–24%). */
const STYLES: Record<string, Record<string, unknown>> = {
  'a drop shadow': {
    styleShadow: true,
    styleShadowDistance: 4,
    styleShadowSize: 1,
  },
  'an outer glow': { styleGlow: true, styleGlowSize: 4 },
  'an inner shadow': {
    styleInnerShadow: true,
    styleInnerShadowDistance: 3.4,
    styleInnerShadowSize: 1,
  },
  'an inner glow': { styleInnerGlow: true, styleInnerGlowSize: 4 },
  'a stroke': { styleStroke: true, styleStrokeWidth: 4 },
  'a stroke of a pattern': {
    styleStroke: true,
    styleStrokeWidth: 4,
    styleStrokeFill: 'pattern',
    styleStrokePatternSize: 5,
  },
  'a bevel': { styleBevel: true, styleBevelSize: 2 },
  satin: { styleSatin: true, styleSatinDistance: 4, styleSatinSize: 4 },
  'a pattern over it': { stylePattern: true, stylePatternSize: 5 },
};

test('the effects of a layer: cropped small, as many pixels as they were', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await start(page);
  await openImage(page, waves);
  const { layerId } = await addLayer(page, 'layer:board');
  const shape = { shape: 'rect', fill: '#ff8800', placement: SMALL };
  await addLayer(page, 'layer:shape', shape, layerId as string);
  const off: Record<string, number> = {};
  for (const [name, style] of Object.entries(STYLES)) {
    await setValues(page, layerId as string, style);
    await keep(page, 'whole');
    const cropped = await crop(page);
    off[name] = await offWhole(page);
    await remove(page, cropped);
    expect(await offItself(page), name).toBe(0);
    const without = Object.keys(style)
      .filter((key) => style[key] === true)
      .map((key) => [key, false]);
    await setValues(page, layerId as string, Object.fromEntries(without));
  }
  // A shadow's soft edge falls between other pixels: a few levels.
  for (const [name, most] of Object.entries(off)) {
    expect(most, name).toBeLessThanOrEqual(8);
  }
});

/** An orange cast, a gray card at the top left, the rest of three colors. */
const cast = {
  name: 'cast.png',
  mimeType: 'image/png',
  buffer: pixelPng(WIDE, HIGH, (x, y) =>
    x < 200 && y < 150
      ? [210, 180, 140]
      : [150 + (x % 50), 110 + (y % 40), 60 + ((x + y) % 30)],
  ),
};
const CARD = box(0.02, 0.02, 0.1, 0.1);
/** The middle of what is left, in the photo and once cropped. */
const middles = async (page: Page, cropped: boolean) => {
  const points = [
    [0.3, 0.3],
    [0.5, 0.5],
    [0.7, 0.7],
  ];
  return colorsAt(
    page,
    points.map(([x, y]) =>
      cropped ? [x, y] : [LEFT.x + x * LEFT.width, LEFT.y + y * LEFT.height],
    ),
  );
};

/**
 * What lies between the photo and the layer that reads the card. The last
 * ones come out up to 4 levels apart themselves on a photo cropped (E-26).
 */
const ROUND = 'tones judged by what is round them';
const BETWEEN: Record<string, [string, Record<string, unknown>][]> = {
  'the photo itself': [],
  'color layers': [
    ['layer:adjust', { temperature: 40, exposure: 15 }],
    ['layer:mixer', { orangeSaturation: -30 }],
  ],
  [ROUND]: [
    ['layer:adjust', { temperature: 40, exposure: 15 }],
    ['layer:tone', { shadows: 40 }],
    ['layer:presence', { clarity: 30 }],
  ],
};

for (const kind of ['balance', 'match'] as const) {
  for (const [on, between] of Object.entries(BETWEEN)) {
    test(`${kind} on ${on}: the colors read off a part the crop cut away stay`, async ({
      page,
    }) => {
      await start(page);
      const photos = kind === 'match' ? [await openImage(page, waves)] : null;
      const photoId = await openImage(page, cast);
      for (const [toolId, values] of between) {
        await addLayer(page, toolId, values, null, photoId);
      }
      const reads = { area: CARD, ...(photos && { photos }) };
      const { stepId } = await addLayer(
        page,
        `layer:${kind}`,
        reads,
        null,
        photoId,
      );
      const before = await middles(page, false);
      const cropped = await crop(page);
      const after = await middles(page, true);
      const off = after.flatMap((color, at) =>
        color.map((value, channel) => Math.abs(value - before[at][channel])),
      );
      expect(Math.max(...off)).toBeLessThanOrEqual(on === ROUND ? 5 : 2);
      // It is that part that tells: with all of the photo they are others.
      await remove(page, cropped);
      await setValues(page, stepId as string, { area: box(0, 0, 1, 1) });
      expect(await middles(page, false)).not.toEqual(before);
    });
  }
}

/** Things past what they may be given, once cropped to 15%. */
async function madeLarge(page: Page) {
  await addLayer(page, 'layer:blur', { radius: 40 });
  await addLayer(page, 'layer:pixelate', {
    size: 4,
    scope: 'inside',
    area: box(0.05, 0.05, 0.2, 0.2),
  });
  await addLayer(page, 'layer:shape', { placement: AROUND, strokeWidth: 100 });
}

// A private window keeps its files in the machine's memory: too little for a
// project beside a work, on a small one.
test.describe('kept on the disk', () => {
  test.use({ diskProfile: true });

  test('cropped, closed, opened again and the crop taken off, all is as it was', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await start(page);
    const photoId = await openFromDisk(page, waves);
    await madeLarge(page);
    const whole = await output(page);
    const cropped = await crop(page);
    const left = await output(page);
    expect([left.width, left.height]).toEqual([180, 120]);
    await expect
      .poll(
        async () =>
          (await isSaved(page)) &&
          (await keptText(page, photoId, 'document.json')).includes(
            'layer:crop',
          ),
        { timeout: 20_000 },
      )
      .toBe(true);
    await reopened(page);
    expect(Buffer.compare((await output(page)).bytes, left.bytes)).toBe(0);
    await remove(page, cropped);
    await idle(page);
    expect(Buffer.compare((await output(page)).bytes, whole.bytes)).toBe(0);
  });

  test('a project saved cropped is as it was when the crop goes', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await page.addInitScript(() =>
      localStorage.setItem('toollyst:works', 'off'),
    );
    await standInLaunchQueue(page);
    await start(page);
    await openImage(page, waves);
    await madeLarge(page);
    const whole = await output(page);
    const cropped = await crop(page);
    const left = await output(page);
    const project = await savedProject(page);
    await start(page);
    await launchFile(page, project);
    await idle(page);
    expect(Buffer.compare((await output(page)).bytes, left.bytes)).toBe(0);
    await remove(page, cropped);
    await idle(page);
    expect(Buffer.compare((await output(page)).bytes, whole.bytes)).toBe(0);
  });
});
