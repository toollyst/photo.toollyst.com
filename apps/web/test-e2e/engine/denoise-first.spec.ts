import type { Page } from '@playwright/test';

import { expect, test } from '../fixtures';
import {
  addLayer,
  call,
  colorsAt,
  openImage,
  type Point,
  photoOf,
  photos,
  setValues,
  start,
} from './agent';
import { noiseModel, noisyPhoto } from './noise';
import { keptOf, keptText, openFromDisk } from './on-disk';

/*
 * The noise model looks at the photo as it was taken, whatever is done to
 * it after (docs/build/items/S-15.md): cropped, turned, sized or its lens
 * corrected, it is asked nothing again.
 */

test.describe.configure({ timeout: 120_000 });

const idle = (page: Page) =>
  expect(page.locator('[aria-busy="true"]')).toHaveCount(0, {
    timeout: 60_000,
  });

type Step = { toolId: string };
/** What is done to the photo itself, then its layers, lowest first. */
async function tools(page: Page): Promise<[string[], string[]]> {
  const { canvas = [], layers = [] } = (await photoOf(page)) as {
    canvas?: Step[];
    layers?: Step[];
  };
  const names = (steps: Step[]) =>
    steps.map(({ toolId }) => toolId.replace('layer:', ''));
  return [names(canvas), names(layers)];
}

const PLACES: Point[] = [
  [0.2, 0.3],
  [0.8, 0.7],
];

/** AI noise reduction as documents had it before: over the canvas steps, as a layer. */
async function madeBefore(page: Page) {
  const { stepId } = await addLayer(page, 'layer:denoise', {
    strength: 70,
    mask: 'linear',
  });
  await setValues(page, stepId as string, { mask: 'none' });
  await idle(page);
  return stepId as string;
}

test.describe('once it is done', () => {
  test.use({ diskProfile: true });

  test('a crop, turns, another size, a lens and lines made straight ask the model nothing, nor does opening it again', async ({
    page,
  }) => {
    const model = await noiseModel(page);
    await start(page);
    const photoId = await openFromDisk(page, noisyPhoto(1500, 1000));
    await addLayer(page, 'layer:denoise', { strength: 70 });
    await idle(page);
    const all = model.tiles.length;
    expect(all).toBeGreaterThan(4);

    const added = async (toolId: string, values: Record<string, unknown>) => {
      const { stepId } = await addLayer(page, toolId, values);
      await idle(page);
      expect(model.tiles, toolId).toHaveLength(all);
      return stepId as string;
    };
    await added('layer:crop', {
      area: { x: 0.1, y: 0.1, width: 0.7, height: 0.8 },
    });
    const turn = await added('layer:transform', { rotate: 90 });
    for (const more of [{ flipH: true }, { angle: 4 }]) {
      await setValues(page, turn, more);
      await idle(page);
    }
    await added('layer:resize', { mode: 'scale', scale: 200 });
    const lens = await added('layer:lens-correction', { distortion: 20 });
    for (const vertical of [10, 25]) {
      await setValues(page, lens, { vertical });
      await idle(page);
    }
    await call(page, 'set_hidden', { photoId: null, id: lens, hidden: true });
    await added('layer:wide-angle', { focal: 20 });
    expect(await tools(page)).toEqual([
      [
        'denoise',
        'lens-correction',
        'wide-angle',
        'transform',
        'crop',
        'resize',
      ],
      [],
    ]);
    expect(model.tiles).toHaveLength(all);

    const before = await colorsAt(page, PLACES);
    await expect
      .poll(() => keptText(page, photoId, 'document.json'))
      .toContain('layer:wide-angle');
    await expect
      .poll(async () => Object.keys(await keptOf(page, photoId)))
      .toContainEqual(expect.stringMatching(/^answers\//));
    await page.reload();
    await page.waitForFunction(() => '__photoE2E' in window);
    await expect.poll(async () => (await photos(page)).length).toBe(1);
    await idle(page);
    expect(await colorsAt(page, PLACES)).toEqual(before);
    expect(model.tiles).toHaveLength(all);
  });
});

test('turned on once the photo is cropped, it looks at all of the photo', async ({
  page,
}) => {
  const model = await noiseModel(page);
  await start(page);
  await openImage(page, noisyPhoto(1500, 1000));
  await addLayer(page, 'layer:crop', {
    area: { x: 0.6, y: 0.6, width: 0.3, height: 0.3 },
  });
  await addLayer(page, 'layer:denoise', { strength: 70 });
  await idle(page);
  // Tiles from the photo's left too, which was cropped off.
  expect(Math.min(...model.tiles.map(({ x }) => x))).toBeLessThan(0.3);
  expect(await tools(page)).toEqual([['denoise', 'crop'], []]);
});

test('made before, it goes under the first crop with what the model drew, and back with it', async ({
  page,
}) => {
  const model = await noiseModel(page);
  await start(page);
  await openImage(page, noisyPhoto(1500, 1000));
  await madeBefore(page);
  expect(await tools(page)).toEqual([[], ['denoise']]);
  const all = model.tiles.length;
  const before = await colorsAt(page, PLACES);
  for (const [toolId, values] of [
    ['layer:crop', { area: { x: 0, y: 0, width: 0.9, height: 1 } }],
    ['layer:lens-correction', { vertical: 10 }],
  ] as const) {
    await addLayer(page, toolId, values);
    await idle(page);
    expect((await tools(page))[0][0]).toBe('denoise');
    await call(page, 'undo', { photoId: null, redo: false });
    await idle(page);
    expect(await tools(page)).toEqual([[], ['denoise']]);
    expect(await colorsAt(page, PLACES)).toEqual(before);
  }
  expect(model.tiles).toHaveLength(all);
});

test('made before on a cropped photo, it stays there: only what comes under it has it run again', async ({
  page,
}) => {
  const model = await noiseModel(page);
  await start(page);
  await openImage(page, noisyPhoto(1500, 1000));
  await addLayer(page, 'layer:crop', {
    area: { x: 0, y: 0, width: 0.9, height: 1 },
  });
  await madeBefore(page);
  const all = model.tiles.length;
  await addLayer(page, 'layer:adjust', { exposure: 10 });
  await idle(page);
  expect(model.tiles).toHaveLength(all);
  await addLayer(page, 'layer:transform', { rotate: 90 });
  await idle(page);
  expect(await tools(page)).toEqual([
    ['transform', 'crop'],
    ['denoise', 'adjust'],
  ]);
  expect(model.tiles.length).toBeGreaterThan(all);
});
