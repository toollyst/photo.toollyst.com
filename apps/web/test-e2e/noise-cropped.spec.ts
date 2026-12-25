import type { Page } from '@playwright/test';

import { openGroup } from './column';
import {
  add,
  aiNoise,
  goTo100,
  keepStage,
  offBy,
  pan,
  pill,
  shownPart,
} from './detail';
import {
  dragSlider,
  open,
  panelOf,
  pickAt,
  takeDropper,
  undoOnce,
} from './develop';
import { call, photos, setValues } from './engine/agent';
import { stepsOf, valuesOf } from './engine/develop';
import { noiseModel, noisyPhoto } from './engine/noise';
import { expect, test, ui } from './fixtures';

/*
 * AI noise reduction on a photo that is cropped, turned, or has its lens
 * corrected (docs/build/items/S-15.md): it is under all of that now, and
 * what it did on a photo as it was opened it does there too.
 */

const idle = (page: Page) =>
  expect(page.locator('[aria-busy="true"]')).toHaveCount(0, {
    timeout: 60_000,
  });

const CROP = { x: 0.4, y: 0.3, width: 0.5, height: 0.6 };

const late = (page: Page, group: string) =>
  panelOf(page)
    .getByRole('region', { name: group, exact: true })
    .locator('[data-noise-late]');

test('at work, with the photo cropped, turned and its lens corrected meanwhile, a dropper is answered now', async ({
  page,
}) => {
  test.setTimeout(90_000);
  const model = await noiseModel(page, { held: true });
  await page.goto('/');
  await open(page, noisyPhoto());
  await add(page, 'layer:adjust', { exposure: 1 });
  await openGroup(page, 'Noise');
  await idle(page);
  await aiNoise(page).click();
  await expect(pill(page)).toBeVisible();
  for (const [toolId, values] of [
    ['layer:crop', { area: CROP }],
    ['layer:transform', { rotate: 90 }],
    ['layer:lens-correction', { vertical: 10 }],
  ] as const) {
    await add(page, toolId, values);
  }
  await expect(pill(page)).toBeVisible();
  await takeDropper(page);
  const started = Date.now();
  await pickAt(page, [0.5, 0.5]);
  await expect
    .poll(async () => (await valuesOf(page, 'layer:adjust'))?.temperature, {
      timeout: 20_000,
    })
    .not.toBeUndefined();
  expect(Date.now() - started).toBeLessThan(5000);
  await expect(pill(page)).toBeVisible();
  model.let();
  await idle(page);
});

test('cropped, at 100 % what is seen comes first, and its strength is dragged in the photo’s own pixels', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const model = await noiseModel(page, { held: true });
  await page.goto('/');
  await open(page, noisyPhoto(3000, 2000));
  await add(page, 'layer:crop', { area: CROP });
  await add(page, 'layer:adjust', { exposure: 1 });
  await goTo100(page, 'Noise');
  await idle(page);
  // The far corner of what the crop left.
  for (let i = 0; i < 3; i++) await pan(page, -400, -300);
  await idle(page);
  const part = await shownPart(page);
  await keepStage(page, 'noisy');
  await aiNoise(page).click();
  model.let(1);
  await expect.poll(() => model.tiles.length).toBeGreaterThan(1);
  // Where the tile's middle is on the photo as cropped; half of one is 256 px.
  const [first] = model.tiles;
  const [x, y] = [
    (first.x - CROP.x) / CROP.width,
    (first.y - CROP.y) / CROP.height,
  ];
  expect(x).toBeGreaterThan(part.left - 256 / 1500);
  expect(x).toBeLessThan(part.right + 256 / 1500);
  expect(y).toBeGreaterThan(part.top - 256 / 1200);
  expect(y).toBeLessThan(part.bottom + 256 / 1200);
  model.let(2);
  await expect
    .poll(async () => {
      await keepStage(page, 'now');
      return (await offBy(page, 'noisy', 'now')).differ;
    })
    .toBeGreaterThan(0.05);
  model.let();
  await idle(page);
  const all = model.tiles.length;

  const drawn = async (name: string) => {
    await keepStage(page, 'now');
    return (await offBy(page, name, 'now')).mean;
  };
  await dragSlider(page, 'AI noise reduction strength', 0.2);
  await idle(page);
  await keepStage(page, 'finished');
  await undoOnce(page);
  await idle(page);
  await expect.poll(() => drawn('finished')).toBeGreaterThan(2);
  // Held, it is the picture that comes at the end, not its smaller copy.
  await dragSlider(page, 'AI noise reduction strength', 0.2, { up: false });
  await expect
    .poll(() => drawn('finished'), { timeout: 20_000 })
    .toBeLessThan(1);
  await expect(panelOf(page).locator('[data-soft]')).toHaveCount(0);
  await page.mouse.up();
  await idle(page);
  expect(model.tiles).toHaveLength(all);
});

test('with a cutout too, Auto and matching exposures run no model', async ({
  page,
}) => {
  test.setTimeout(60_000);
  const model = await noiseModel(page, { also: ['cutout'] });
  await page.goto('/');
  await open(page, noisyPhoto(900, 600, 'one.png', 3));
  await add(page, 'layer:crop', { area: CROP });
  await add(page, 'layer:cutout', {});
  await openGroup(page, 'Noise');
  await aiNoise(page).click();
  await idle(page);
  const before = [model.tiles.length, model.others.length];
  expect(Math.min(...before)).toBeGreaterThan(0);
  await call(page, 'select', { photoId: null, id: 'source', same: null });
  const steps = JSON.stringify(await stepsOf(page));
  await ui(page)
    .column.getByRole('button', { name: 'Auto', exact: true })
    .first()
    .click();
  await expect
    .poll(async () => JSON.stringify(await stepsOf(page)))
    .not.toBe(steps);
  await idle(page);
  const runs = () => [model.tiles.length, model.others.length];
  expect(runs()).toEqual(before);
  // Against another photo: this one is measured, and moved.
  const [{ photoId }] = await photos(page);
  const light = (await call(page, 'new_canvas', {
    width: 300,
    height: 200,
    background: '#d0d0d0',
    name: 'light',
  })) as { photoId: string };
  const { photos: matched } = (await call(page, 'copy_to_all_photos', {
    photoId: light.photoId,
    action: 'match_exposures',
  })) as { photos: { photoId: string; changed: boolean }[] };
  expect(matched).toMatchObject([{ photoId, changed: true }]);
  await idle(page);
  expect(runs()).toEqual(before);
});

test('before it is turned on it says it looks at what is cropped off too; made over a crop before, the lens says it runs again', async ({
  page,
}) => {
  await noiseModel(page);
  await page.goto('/');
  await open(page, noisyPhoto(900, 600));
  await openGroup(page, 'Noise');
  const whole = panelOf(page).getByText('It looks at the whole photo');
  await expect(aiNoise(page)).toBeVisible();
  await expect(whole).toHaveCount(0);
  await add(page, 'layer:crop', { area: CROP });
  await expect(whole).toBeVisible();
  await openGroup(page, 'Lens');
  await openGroup(page, 'Perspective');
  for (const group of ['Lens', 'Perspective']) {
    await expect(late(page, group)).toHaveCount(0);
  }

  // As documents had it before: a layer over the crop.
  const { stepId } = (await call(page, 'add_layer', {
    photoId: null,
    toolId: 'layer:denoise',
    values: { mask: 'linear' },
    layerId: null,
  })) as { stepId: string };
  await setValues(page, stepId, { mask: 'none' });
  await call(page, 'select', { photoId: null, id: 'source', same: null });
  for (const group of ['Lens', 'Perspective']) {
    await expect(late(page, group)).toContainText('runs again');
  }
  const noise = await openGroup(page, 'Noise');
  await noise.getByRole('button', { name: /^Reset noise/i }).click();
  await aiNoise(page).click();
  await idle(page);
  for (const group of ['Lens', 'Perspective']) {
    await expect(late(page, group)).toHaveCount(0);
  }
  expect((await stepsOf(page)).map(({ toolId }) => toolId)).toEqual([
    'layer:denoise',
    'layer:crop',
  ]);
  expect((await photos(page)).length).toBe(1);
});
