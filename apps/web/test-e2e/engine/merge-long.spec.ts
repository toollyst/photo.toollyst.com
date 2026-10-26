import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures';
import { addLayer, decode, exported, newCanvas, start } from './agent';

/*
 * A merge of many shots at 24 MP (the user, 2026-10-26, as Lightroom: the
 * 2048 px preview of any number of shots right away, full size in the
 * background with progress, an export waiting for it). While the
 * full-size pass works, nothing waits on it: a layer added above shows at
 * once, and the pass carries on for it; another photo's edit shows at
 * once; an export gets the full-size result. A value changed under it
 * stops the pass at its next piece (`stack stops …` in the exact layers).
 */

/**
 * 12 MP shots, 24 of them: past the preview's size, held in memory and on
 * the browser's scratch here (Playwright's own 2.1 GB), focus stacked, a
 * full-size pass of about two seconds to edit under.
 */
const WIDTH = 4000;
const HEIGHT = 3000;
const SHOTS = 24;

type Shown = { previews: string[]; steps: string[] };
type Progress = { done: number; total: number; message: string | null };
type Client = {
  photoShown(photoId: string): Shown;
  photoProgress(photoId: string): Progress | null;
};

/** The photo's layers showing their preview, and those with their full-size result. */
const shownOf = (page: Page, photoId: string) =>
  page.evaluate(
    (id) =>
      (window as unknown as { __photoE2E: Client }).__photoE2E.photoShown(id),
    photoId,
  );

/** How far the photo's merge is, as the stage shows it. */
const progressOf = (page: Page, photoId: string) =>
  page.evaluate(
    (id) =>
      (window as unknown as { __photoE2E: Client }).__photoE2E.photoProgress(
        id,
      ),
    photoId,
  );

/**
 * Shots focus stacked onto the last, and a small photo
 * beside them: the merged photo's id, the merge's step and the other's id.
 */
async function merging(page: Page) {
  await start(page);
  const other = await newCanvas(page, 800, 600, '#ffffff', 'Other');
  const shots: string[] = [];
  for (let k = 0; k < SHOTS; k++) {
    shots.push(await newCanvas(page, WIDTH, HEIGHT, '#808080', `Shot ${k}`));
  }
  const photoId = shots.pop() as string;
  const { stepId } = await addLayer(
    page,
    'layer:stack',
    { photos: shots, mode: 'focus', align: false },
    null,
    photoId,
  );
  return { photoId, stepId: stepId as string, other };
}

/**
 * Waits until the merge shows its preview and its full size is being
 * worked out, not yet half done (told as the GPU does each piece).
 */
async function fullSizeWorking(page: Page, photoId: string, stepId: string) {
  await expect
    .poll(
      async () => {
        const shown = await shownOf(page, photoId);
        const now = await progressOf(page, photoId);
        return (
          shown.previews.includes(stepId) &&
          !shown.steps.includes(stepId) &&
          !!now &&
          now.done < now.total / 2
        );
      },
      { timeout: 120_000, intervals: [20] },
    )
    .toBe(true);
}

/** Whether `layer` of `photoId` showed before the merge's full size was done. */
async function shownFirst(
  page: Page,
  merged: { photoId: string; stepId: string },
  photoId: string,
  layer: string,
) {
  let order = 'waiting';
  await expect
    .poll(
      async () => {
        const shown = await shownOf(page, photoId);
        const merge = await shownOf(page, merged.photoId);
        if (shown.previews.includes(layer) || shown.steps.includes(layer)) {
          order = merge.steps.includes(merged.stepId) ? 'after' : 'before';
        } else if (merge.steps.includes(merged.stepId)) {
          order = 'after';
        }
        return order;
      },
      { timeout: 120_000, intervals: [20] },
    )
    .not.toBe('waiting');
  return order;
}

// One at a time: each fills the GPU with its shots.
test.describe.configure({ mode: 'serial', timeout: 300_000 });

test('a layer added above shows while the merge works out full size, which carries on', async ({
  page,
}) => {
  const merged = await merging(page);
  const { photoId, stepId } = merged;
  await fullSizeWorking(page, photoId, stepId);
  const { stepId: grain } = await addLayer(
    page,
    'layer:grain',
    { amount: 10, size: 1, color: false },
    null,
    photoId,
  );
  // The merge's progress meanwhile, from the full-size pass's first piece.
  const told: number[] = [];
  const telling = (async () => {
    while (!(await shownOf(page, photoId)).steps.includes(stepId)) {
      const now = await progressOf(page, photoId);
      if (now && (told.length || now.done < now.total)) told.push(now.done);
    }
  })();
  expect(await shownFirst(page, merged, photoId, grain as string)).toBe(
    'before',
  );
  await telling;
  // It never starts again: it counts on to its end.
  expect(told.length).toBeGreaterThan(1);
  for (let i = 1; i < told.length; i++) {
    expect(told[i]).toBeGreaterThanOrEqual(told[i - 1]);
  }
});

test("another photo's edit shows while the merge works out full size", async ({
  page,
}) => {
  const merged = await merging(page);
  await fullSizeWorking(page, merged.photoId, merged.stepId);
  const { stepId: grain } = await addLayer(
    page,
    'layer:grain',
    { amount: 10, size: 1, color: false },
    null,
    merged.other,
  );
  expect(await shownFirst(page, merged, merged.other, grain as string)).toBe(
    'before',
  );
});

test('an export while the merge works out full size gets the full-size result', async ({
  page,
}) => {
  const merged = await merging(page);
  await fullSizeWorking(page, merged.photoId, merged.stepId);
  const file = await exported(page, { photoId: merged.photoId });
  const { width, height } = await decode(page, file);
  expect([width, height]).toEqual([WIDTH, HEIGHT]);
  expect((await shownOf(page, merged.photoId)).steps).toContain(merged.stepId);
});
