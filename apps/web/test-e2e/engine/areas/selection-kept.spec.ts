import type { Page } from '@playwright/test';

import { expect, test, ui } from '../../fixtures';
import { agentOnMask } from '../../masks/mask';
import {
  edgeOf,
  edgeThere,
  maskOf,
  selectArea,
  useSelection,
} from '../../selection/selection';
import {
  addLayer,
  box,
  call,
  colorsAt,
  exported,
  launchFile,
  photos,
  setValues,
  standInLaunchQueue,
  start,
  undo,
} from '../agent';
import { keptOf, keptText } from '../files/on-disk';
import { startWithEveryModel } from '../models/every-model';
import { drawn, idle, isSaved, reopened, savedProject } from '../models/kept';

/*
 * What is selected, and what was saved of it, keep what they came to
 * (docs/build/items/S-39.md): opened again, cropped and turned they are the
 * same and no model runs; what a crop lets out is found there alone.
 */

test.use({ diskProfile: true });
test.describe.configure({ timeout: 120_000 });

const SIZE = [1200, 800] as const;
const WHOLE = box(0, 0, 1, 1);

type Kept = { of: string; shape: unknown };

/** The work's document as it is written, once nothing is left to write. */
async function documentOf(page: Page, photoId: string) {
  if (!(await isSaved(page))) return null;
  const text = await keptText(page, photoId, 'document.json').catch(() => '');
  if (!text) return null;
  return JSON.parse(text) as { drawn?: Kept[] };
}

/** Waits until `count` pictures of what is selected are kept with the work. */
const keptPictures = (page: Page, photoId: string, count = 1) =>
  expect
    .poll(async () => (await documentOf(page, photoId))?.drawn?.length ?? 0, {
      timeout: 20_000,
    })
    .toBe(count);

/** What a model finds, as an agent asks for it. */
const FOUND: Record<string, Record<string, unknown>> = {
  subject: { kind: 'subject' },
  sky: { kind: 'sky' },
  depth: { kind: 'depth', xy: [0, 60], tolerance: 10 },
  'a thing': { kind: 'object', xy: [0.5, 0.3, 0.25, 0.5] },
  people: { kind: 'people' },
};

/** The mask of what is selected, once its line is there; no layer is picked, whose own box may be shown instead. */
async function selected(page: Page) {
  await call(page, 'select', { photoId: null, id: 'source', same: null });
  await idle(page);
  await edgeThere(page);
  return maskOf(page);
}

/** The values of what is selected over a part of the photo, 0–1 of it as it is shown now. */
const values = async (page: Page, part: ReturnType<typeof box>) => {
  const all = await maskOf(page);
  if (!all) throw new Error('Nothing is selected.');
  // Whole pixels, whatever a crop is a share of.
  const at = Array.from({ length: 400 }, (_, i): [number, number] => {
    const [column, row] = [i % 20, Math.floor(i / 20)];
    return [
      Math.floor((part.x + (column / 20) * part.width) * all.width + 0.01),
      Math.floor((part.y + (row / 20) * part.height) * all.height + 0.01),
    ];
  });
  return (await maskOf(page, at))?.values ?? [];
};

test('the subject selected, and a selection saved: the work and the project opened again have them, and no model runs', async ({
  page,
}) => {
  await standInLaunchQueue(page);
  const model = await startWithEveryModel(page);
  const { photoId } = await drawn(page, model, SIZE, async (page) => {
    await selectArea(page, FOUND.sky);
    await useSelection(page, { action: 'feather', amount: 2 });
    await call(page, 'channels', {
      photoId: null,
      action: 'save',
      id: null,
      name: 'Sky',
      how: null,
    });
    await selectArea(page, FOUND.subject);
  });
  const subject = await selected(page);
  await keptPictures(page, photoId, 2);
  const project = await savedProject(page);
  const runs = { ...model.runs };

  const load = () =>
    call(page, 'channels', {
      photoId: null,
      action: 'load',
      id: 'channel-1',
      name: null,
      how: 'replace',
    });
  await reopened(page);
  expect((await selected(page))?.digest).toBe(subject?.digest);
  await load();
  const sky = await selected(page);
  expect(sky?.digest).not.toBe(subject?.digest);
  await undo(page);
  expect((await selected(page))?.digest).toBe(subject?.digest);
  expect(model.runs).toEqual(runs);

  // On a device that never had a model, from the file alone.
  await model.without();
  await page.evaluate(() => localStorage.setItem('toollyst:works', 'off'));
  await start(page);
  await launchFile(page, project);
  await idle(page);
  expect(await photos(page)).toHaveLength(1);
  expect((await selected(page))?.digest).toBe(subject?.digest);
  await load();
  expect((await selected(page))?.digest).toBe(sky?.digest);
  // And it is used there: a color where the sky is, none on the ground.
  await useSelection(page, { action: 'fill', color: '#ff0000' });
  await idle(page);
  const [above, below] = await colorsAt(page, [
    [0.2, 0.1],
    [0.2, 0.9],
  ]);
  expect(above[0]).toBeGreaterThan(240);
  expect(above[2]).toBeLessThan(15);
  expect(below[0]).toBeLessThan(150);
  expect(model.runs).toEqual(runs);
  expect(model.asked).toEqual([]);
});

for (const [name, found] of Object.entries(FOUND)) {
  for (const waits of [true, false]) {
    test(`${name} selected, ${waits ? 'then' : 'and at once'} cropped and turned: what is left is the same, and no model runs`, async ({
      page,
    }) => {
      const model = await startWithEveryModel(page);
      const { photoId } = await drawn(page, model, SIZE, (page) =>
        selectArea(page, found),
      );
      const part = box(0.25, 0.25, 0.5, 0.5);
      const before = await values(page, part);
      if (waits) await keptPictures(page, photoId);
      else {
        // The very same, cropped before it could rest.
        await selectArea(page, { kind: 'rect', xy: [0, 0, 0.1, 0.1] });
        await selectArea(page, found);
      }
      const runs = { ...model.runs };
      const { stepId } = await addLayer(page, 'layer:crop', {
        aspect: 'free',
        area: part,
      });
      const cropped = await selected(page);
      expect(await values(page, WHOLE)).toEqual(before);
      await addLayer(page, 'layer:transform', { rotate: 90 });
      const turned = await selected(page);
      expect([turned?.width, turned?.height]).toEqual([400, 600]);
      for (const count of ['all', 'none', 'between'] as const) {
        expect(turned?.[count], count).toBe(cropped?.[count]);
      }
      await call(page, 'remove', { photoId, id: stepId });
      await selected(page);
      expect(model.runs).toEqual(runs);
    });
  }
}

test('what was found while the photo was cropped goes on over what the crop lets out, and stays where it was', async ({
  page,
}) => {
  const model = await startWithEveryModel(page);
  const part = box(0.25, 0.1, 0.5, 0.5);
  let crop = '';
  const { photoId } = await drawn(page, model, SIZE, async (page) => {
    crop = (await addLayer(page, 'layer:crop', { aspect: 'free', area: part }))
      .stepId as string;
    const { stepId } = await addLayer(page, 'layer:adjust', { exposure: -60 });
    await selectArea(page, { ...FOUND.sky, mask: stepId, how: 'add' });
    await selectArea(page, FOUND.sky);
  });
  await selected(page);
  await keptPictures(page, photoId);
  const before = await values(page, WHOLE);
  const undos = async () =>
    (
      (await call(page, 'history', {
        photoId,
        action: 'list',
        limit: 100,
      })) as unknown as { count: number }
    ).count;
  const count = await undos();
  const runs = model.runs.sky;

  await setValues(page, crop, { aspect: 'free', area: WHOLE });
  await expect
    .poll(() => model.runs.sky, { timeout: 20_000 })
    .toBeGreaterThan(runs);
  // The sky reaches the photo's own edges now: in what is selected, and in the mask.
  await expect
    .poll(async () => (await maskOf(page, [[20, 20]]))?.values, {
      timeout: 20_000,
    })
    .toEqual([255]);
  expect(await values(page, part)).toEqual(before);
  await expect
    .poll(async () => (await colorsAt(page, [[0.02, 0.03]]))[0][2], {
      timeout: 20_000,
    })
    .toBeLessThan(150);
  await selectArea(page, { kind: 'rect', xy: [0, 0, 1, 1] });
  expect(await undos()).toBe(count + 2);
});

test('opened again, a value of what is selected is changed and a shape added, and no model runs', async ({
  page,
}) => {
  const model = await startWithEveryModel(page);
  const { photoId } = await drawn(page, model, SIZE, async (page) => {
    await selectArea(page, FOUND.depth);
    await selected(page);
    await selectArea(page, { ...FOUND.sky, how: 'add' });
    await selected(page);
    await selectArea(page, { ...FOUND.people, how: 'add' });
    await selected(page);
    await selectArea(page, {
      kind: 'object',
      xy: [0.62, 0.55],
      how: 'subtract',
    });
  });
  await selected(page);
  // The four found, and all of them put together.
  await keptPictures(page, photoId, 4);
  await expect.poll(() => isSaved(page), { timeout: 20_000 }).toBe(true);
  const runs = { ...model.runs };
  await reopened(page);
  await selected(page);
  for (const again of [
    { kind: 'rect', xy: [0, 0, 0.3, 0.3], how: 'add' },
    { kind: 'depth', xy: [10, 45], tolerance: 5, how: 'intersect' },
    { ...FOUND.sky, how: 'add' },
    { ...FOUND.people, how: 'subtract' },
    { kind: 'object', xy: [0.62, 0.55], how: 'add' },
  ]) {
    await selectArea(page, again);
    expect(await selected(page)).not.toBeNull();
  }
  expect(model.runs).toEqual(runs);
});

/** Two hundred strokes on the edge of the sky, most of them finding it again. */
const STROKES = Array.from({ length: 200 }, (_, i) => ({
  points: [
    0.1 + (i % 20) * 0.04,
    0.5 + (i % 7) * 0.01,
    0.14 + (i % 20) * 0.04,
    0.5 + (i % 5) * 0.012,
  ],
  size: 3,
  brush: i % 3 ? 'find' : 'add',
}));

test('an edge refined with two hundred strokes is not found again when its work is opened', async ({
  page,
}) => {
  const model = await startWithEveryModel(page);
  const { photoId } = await drawn(page, model, SIZE, async (page) => {
    await selectArea(page, FOUND.sky);
    await useSelection(page, {
      action: 'refine',
      refine: { radius: 1, strokes: STROKES },
    });
  });
  // Two hundred strokes found by the processor alone take seconds.
  await expect(edgeOf(page)).toHaveAttribute('data-selection-edge', 'there', {
    timeout: 20_000,
  });
  const first = await selected(page);
  await keptPictures(page, photoId, 2);
  await reopened(page);
  expect((await selected(page))?.digest).toBe(first?.digest);
  await expect(ui(page).stage).toBeVisible();
});

/** How many strokes on an edge the workers found since the page was opened. */
const strokesFound = async (page: Page) =>
  (
    await Promise.all(
      page
        .workers()
        .map((worker) =>
          worker.evaluate(
            () => performance.getEntriesByName('photo:edge-stroke').length,
          ),
        ),
    )
  ).reduce((sum, count) => sum + count, 0);

test('opened again, or on another device, an edge goes on from its strokes: a value changed finds none again, one more is found alone', async ({
  page,
}) => {
  const strokes = STROKES.slice(0, 60);
  const refine = (values: Record<string, unknown>) =>
    useSelection(page, { action: 'refine', refine: values });
  await standInLaunchQueue(page);
  const model = await startWithEveryModel(page);
  const { photoId } = await drawn(page, model, SIZE, async (page) => {
    await selectArea(page, FOUND.sky);
    await useSelection(page, {
      action: 'refine',
      refine: { radius: 1, strokes },
    });
  });
  await expect(edgeOf(page)).toHaveAttribute('data-selection-edge', 'there', {
    timeout: 20_000,
  });
  const first = await selected(page);
  const found = strokes.filter(({ brush }) => brush === 'find').length;
  expect(await strokesFound(page)).toBeGreaterThanOrEqual(found);
  // What each change gives, never closed.
  await refine({ radius: 2.5 });
  const wider = await selected(page);
  const more = { ...STROKES[61], brush: 'find' };
  await refine({ strokes: [more] });
  const painted = await selected(page);
  expect(new Set([first, wider, painted].map((a) => a?.digest)).size).toBe(3);
  await undo(page);
  await undo(page);
  expect((await selected(page))?.digest).toBe(first?.digest);
  const kept = () =>
    keptOf(page, photoId)
      .then((files) =>
        Object.keys(files).filter((name) => name.includes('strokes-')),
      )
      .catch(() => []);
  await expect.poll(kept, { timeout: 30_000 }).not.toEqual([]);
  await expect.poll(() => isSaved(page), { timeout: 20_000 }).toBe(true);
  const project = await savedProject(page);

  const goesOn = async () => {
    expect((await selected(page))?.digest).toBe(first?.digest);
    await refine({ radius: 2.5 });
    expect((await selected(page))?.digest).toBe(wider?.digest);
    expect(await strokesFound(page)).toBe(0);
    await refine({ strokes: [more] });
    expect((await selected(page))?.digest).toBe(painted?.digest);
    expect(await strokesFound(page)).toBe(1);
  };
  await reopened(page);
  await goesOn();
  await model.without();
  await page.evaluate(() => localStorage.setItem('toollyst:works', 'off'));
  await start(page);
  await launchFile(page, project);
  await idle(page);
  await goesOn();
});

test('a mask’s edge refined with two hundred strokes is opened as the pixels it came to', async ({
  page,
}) => {
  const model = await startWithEveryModel(page);
  let layer = '';
  const { photoId, bytes } = await drawn(page, model, SIZE, async (page) => {
    const { stepId } = await addLayer(page, 'layer:adjust', { exposure: -60 });
    await selectArea(page, { ...FOUND.sky, mask: stepId, how: 'add' });
    layer = stepId as string;
    await agentOnMask(page, layer, 'refine', {
      refine: { radius: 1, strokes: STROKES },
    });
  });
  // Another radius, never closed; and back.
  const wider = async () => {
    await agentOnMask(page, layer, 'refine', { refine: { radius: 2.5 } });
    await idle(page);
    return (await exported(page, { photoId })).bytes;
  };
  const whole = await wider();
  expect(Buffer.compare(whole, bytes)).not.toBe(0);
  await undo(page);
  await expect
    .poll(
      async () =>
        Object.keys(await keptOf(page, photoId).catch(() => ({}))).some(
          (name) => name.includes('strokes-'),
        ),
      { timeout: 30_000 },
    )
    .toBe(true);
  await expect.poll(() => isSaved(page), { timeout: 20_000 }).toBe(true);
  type Shape = { area?: { modify?: unknown[] }; drawn?: { shape: unknown } };
  const { steps } = JSON.parse(
    await keptText(page, photoId, 'document.json'),
  ) as {
    steps: {
      values: { maskSelection?: { parts: { shape: Shape }[] } };
    }[];
  };
  const edge = steps
    .flatMap(({ values }) => values.maskSelection?.parts ?? [])
    .find(({ shape }) => shape.area?.modify?.length);
  // Its strokes are there to be changed, and what is drawn beside them.
  expect(edge?.shape.drawn?.shape).toMatchObject({ kind: 'pixels' });
  const runs = { ...model.runs };
  await reopened(page);
  expect(Buffer.compare((await exported(page, { photoId })).bytes, bytes)).toBe(
    0,
  );
  expect(Buffer.compare(await wider(), whole)).toBe(0);
  expect(await strokesFound(page)).toBe(0);
  expect(model.runs).toEqual(runs);
});
