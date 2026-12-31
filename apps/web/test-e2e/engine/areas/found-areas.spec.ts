import type { Page } from '@playwright/test';
import { keptFinders, standInFoundModels } from '../../files/found-models';
import { expect, stubFaceModel, test } from '../../fixtures';
import {
  useSelection as changeSelection,
  maskOf,
  selectArea,
  selectedNow,
} from '../../selection/selection';
import { THINGS, thingsPhoto } from '../../things';
import {
  addLayer,
  call,
  keepModels,
  modelsKept,
  openImage,
  refused,
  setValues,
  start,
  undo,
} from '../agent';

/*
 * Selecting what is found in a photo (docs/build/items/S-21.md): the thing
 * at a point, one person, the color picked, the sky, the subject and all
 * but it. What was picked stays what it was as layers and crops come, and
 * no model looks at a photo twice. The models are stand-ins whose answers
 * are known (`found-models.ts`).
 */

async function open(page: Page, options = {}) {
  const models = await standInFoundModels(page, options);
  await stubFaceModel(page, [
    { x: 0.3, y: 0.3, size: 0.2 },
    { x: 0.7, y: 0.3, size: 0.2 },
  ]);
  await keepModels(page, keptFinders());
  await start(page);
  await modelsKept(page);
  await openImage(page, thingsPhoto());
  return models;
}

const at = ([x, y]: readonly [number, number]) => [x / 600, y / 400];

const crop = (page: Page, x: number, width: number) =>
  addLayer(page, 'layer:crop', {
    area: { x: x / 600, y: 0, width: width / 600, height: 1 },
  });
const uncrop = (page: Page, { stepId }: { stepId: string }) =>
  setValues(page, stepId, null, {
    'layer.area': { x: 0, y: 0, width: 1, height: 1 },
  });

test('the thing at a point is a part, the middle or the whole of it, and nothing where nothing is', async ({
  page,
}) => {
  const { runs } = await open(page);
  const { shirt } = THINGS;
  const boxes: Record<string, number[] | null | undefined> = {};
  for (const take of [null, 'part', 'middle', 'whole']) {
    await selectArea(page, { kind: 'object', xy: at(shirt.at), take });
    boxes[take ?? 'first'] = (await maskOf(page))?.box;
  }
  // The shirt, some of who wears it round it, and all of them, to a cell of the model's.
  const close = (box: number[] | null | undefined, to: readonly number[]) => {
    for (const [i, side] of to.entries()) {
      expect(Math.abs((box?.[i] ?? 0) - side)).toBeLessThanOrEqual(4);
    }
  };
  close(boxes.part, shirt.part);
  close(boxes.whole, shirt.whole);
  expect(boxes.first).toEqual(boxes.part);
  const [partWidth, middleWidth, wholeWidth] = [
    boxes.part?.[2] ?? 0,
    boxes.middle?.[2] ?? 0,
    boxes.whole?.[2] ?? 0,
  ];
  expect(middleWidth).toBeGreaterThan(partWidth + 4);
  expect(middleWidth).toBeLessThan(wholeWidth - 4);
  // One look at the photo; the answers of one point are one ask.
  expect([runs.encoder, runs.decoder]).toEqual([1, 1]);

  const before = await selectedNow(page);
  expect(
    await refused(page, 'select_area', {
      photoId: null,
      kind: 'object',
      how: 'replace',
      xy: at(THINGS.nowhere),
    }),
  ).toContain('Nothing was found there');
  expect(await selectedNow(page)).toEqual(before);
});

test('what was picked is kept through a fill, and no model looks again', async ({
  page,
}) => {
  const { runs } = await open(page);
  const pick = async (args: Record<string, unknown>, invert = false) => {
    await selectArea(page, args);
    if (invert) await changeSelection(page, { action: 'invert' });
    const picked = await maskOf(page);
    const { stepId } = await changeSelection(page, {
      action: 'fill',
      color: '#ff0000',
    });
    const looks = { ...runs };
    expect((await maskOf(page))?.digest).toBe(picked?.digest);
    expect(runs).toEqual(looks);
    await call(page, 'remove', { photoId: null, id: stepId });
    return picked;
  };
  const all = async () => {
    const subject = await pick({ kind: 'subject' });
    const background = await pick({ kind: 'subject' }, true);
    // Exactly the rest: each pixel's two are all of it.
    expect(background?.none).toBe(subject?.all);
    expect(background?.all).toBe(subject?.none);
    await pick({ kind: 'sky' });
    await pick({ kind: 'depth', xy: [0, 40], tolerance: 0 });
    await pick({ kind: 'object', xy: at(THINGS.ball.at) });
    await pick({ kind: 'people', people: { person: 2, parts: null } });
  };
  // Just opened, then cropped, then with a layer of text on it.
  await all();
  const cropped = await crop(page, 60, 480);
  await all();
  await uncrop(page, cropped as { stepId: string });
  await addLayer(page, 'layer:text', { text: 'Over it', size: 6 });
  await all();
});

test('a thing pressed where a crop cuts it off is asked for by what is left of it, and is itself again without the crop', async ({
  page,
}) => {
  await open(page);
  await selectArea(page, { kind: 'object', xy: at(THINGS.shirt.at) });
  const whole = await maskOf(page);
  // The point is at 150; the shirt goes on to 200.
  const cut = await crop(page, 170, 400);
  const cropped = await maskOf(page);
  expect(cropped?.box?.[0]).toBe(0);
  expect(Math.abs((cropped?.box?.[2] ?? 0) - 30)).toBeLessThanOrEqual(5);
  await uncrop(page, cut as { stepId: string });
  expect((await maskOf(page))?.digest).toBe(whole?.digest);
});

test('a color picked where a crop cuts it off goes by the color it was, and is what it was without it', async ({
  page,
}) => {
  await open(page);
  // Of the shirt's green, joined.
  await selectArea(page, {
    kind: 'color',
    xy: at(THINGS.shirt.at),
    tolerance: 32,
  });
  const whole = await maskOf(page, [THINGS.shirt.at, THINGS.ball.at]);
  expect(whole?.values).toEqual([255, 0]);
  const cut = await crop(page, 170, 400);
  // What is left of the green; the person beside it, at the same edge, is another color.
  const cropped = await maskOf(page, [
    [5, 200],
    [5, 100],
    [100, 200],
  ]);
  expect(cropped?.values).toEqual([255, 0, 0]);
  await uncrop(page, cut as { stepId: string });
  expect((await maskOf(page))?.digest).toBe(whole?.digest);
});

test('one person of two is picked by their number, whole', async ({ page }) => {
  await open(page);
  await selectArea(page, {
    kind: 'people',
    people: { person: 2, parts: null },
  });
  const second = await maskOf(page);
  expect((await selectedNow(page))?.shapes).toBe('people (person 2)');
  const [left, , width] = second?.box ?? [0, 0, 0];
  expect(left).toBeGreaterThan(280);
  expect(width).toBeGreaterThan(50);
  await undo(page);
  expect(await selectedNow(page)).toBeUndefined();
});
