import type { Page } from '@playwright/test';
import { expect, onSoftwareAdapter, test } from '../fixtures';
import { addLayer, decode, exported, newCanvas, start } from './agent';

/*
 * A merge of many shots at 24 MP (the user, 2026-10-26, as Lightroom: the
 * 2048 px preview of any number of shots right away, full size in the
 * background with progress, an export waiting for it). While the
 * full-size pass works, nothing waits on it: a layer added above shows at
 * once, and the pass carries on for it; another photo's edit shows at
 * once; an export gets the full-size result. A value changed under it
 * stops the pass at its next piece (`stack stops …` in the exact layers).
 * The full-size pass is held before its first piece (`holdMerge`) while
 * the edit is made and shown, then let go: the order at any load, never
 * raced against the clock.
 */

// Its shots go to the scratch, gigabytes of them.
test.use({ diskProfile: true });

/**
 * 12 MP shots, 24 of them: past the preview's size, held in memory and on
 * the browser's scratch, focus stacked, a full-size pass of about two
 * seconds to edit under.
 */
const ON_GPU = { width: 4000, height: 3000, shots: 24 };

/**
 * Where there is no GPU the processor takes a second for each shot at
 * 12 MP, five minutes a test: 5 MP shots, six of them. Still past the
 * preview's size (2560 px), and still merged in pieces that each tell how
 * far (two groups of shots, weighed and then blended).
 */
const ON_SOFTWARE = { width: 2600, height: 1950, shots: 6 };

type Shown = { previews: string[]; steps: string[] };
type Progress = { done: number; total: number; message: string | null };
type Client = {
  photoShown(photoId: string): Shown;
  photoProgress(photoId: string): Progress | null;
  holdMerge(): Promise<void>;
  releaseMerge(): void;
};

/** The photo's layers showing their preview, and those with their full-size result. */
const shownOf = (page: Page, photoId: string) =>
  page.evaluate(
    (id) =>
      (window as unknown as { __photoE2E: Client }).__photoE2E.photoShown(id),
    photoId,
  );

/**
 * Shots focus stacked onto the last, its full-size pass held before its
 * first piece, and a small photo beside them: the merged photo's id and
 * size, the merge's step and the other's id, once the merge shows its
 * preview and its full size waits.
 */
async function merging(page: Page) {
  await start(page);
  const {
    width,
    height,
    shots: count,
  } = (await onSoftwareAdapter(page)) ? ON_SOFTWARE : ON_GPU;
  const other = await newCanvas(page, 800, 600, '#ffffff', 'Other');
  const shots: string[] = [];
  for (let k = 0; k < count; k++) {
    shots.push(await newCanvas(page, width, height, '#808080', `Shot ${k}`));
  }
  const photoId = shots.pop() as string;
  const held = page.evaluate(() =>
    (window as unknown as { __photoE2E: Client }).__photoE2E.holdMerge(),
  );
  const { stepId } = await addLayer(
    page,
    'layer:stack',
    { photos: shots, mode: 'focus', align: false },
    null,
    photoId,
  );
  await held;
  const merged = { photoId, stepId: stepId as string, other, width, height };
  await expect
    .poll(async () => (await shownOf(page, photoId)).previews)
    .toContain(merged.stepId);
  return merged;
}

/** Shows when `layer` of `photoId` shows, its preview or full size, while the merge is held. */
async function shownWhileHeld(
  page: Page,
  merged: { photoId: string; stepId: string },
  photoId: string,
  layer: string,
) {
  await expect
    .poll(async () => {
      const shown = await shownOf(page, photoId);
      return shown.previews.includes(layer) || shown.steps.includes(layer);
    })
    .toBe(true);
  expect((await shownOf(page, merged.photoId)).steps).not.toContain(
    merged.stepId,
  );
}

/**
 * Lets the held merge go on and watches it in the page to its end: the
 * progress it tells (each change), from its first piece.
 */
const released = (page: Page, merged: { photoId: string; stepId: string }) =>
  page.evaluate(async ({ photoId, stepId }) => {
    const e2e = (window as unknown as { __photoE2E: Client }).__photoE2E;
    const told: number[] = [];
    e2e.releaseMerge();
    while (!e2e.photoShown(photoId).steps.includes(stepId)) {
      const now = e2e.photoProgress(photoId);
      if (now && told.at(-1) !== now.done) told.push(now.done);
      await new Promise((resolve) => setTimeout(resolve, 2));
    }
    return told;
  }, merged);

// One at a time: each fills the GPU with its shots.
test.describe.configure({ mode: 'serial', timeout: 300_000 });

test('a layer added above shows while the merge works out full size, which carries on', async ({
  page,
}) => {
  const merged = await merging(page);
  const { photoId, stepId } = merged;
  const { stepId: grain } = await addLayer(
    page,
    'layer:grain',
    { amount: 10, size: 1, color: false },
    null,
    photoId,
  );
  await shownWhileHeld(page, merged, photoId, grain as string);
  const told = await released(page, merged);
  // It never starts again: it counts on to its end.
  expect(told.length).toBeGreaterThan(1);
  for (let i = 1; i < told.length; i++) {
    expect(told[i]).toBeGreaterThanOrEqual(told[i - 1]);
  }
  expect((await shownOf(page, photoId)).steps).toContain(stepId);
  // The layer above it, worked out on it next.
  await expect
    .poll(async () => (await shownOf(page, photoId)).steps)
    .toContain(grain);
});

test("another photo's edit shows while the merge works out full size", async ({
  page,
}) => {
  const merged = await merging(page);
  const { stepId: grain } = await addLayer(
    page,
    'layer:grain',
    { amount: 10, size: 1, color: false },
    null,
    merged.other,
  );
  await shownWhileHeld(page, merged, merged.other, grain as string);
  await released(page, merged);
});

test('an export while the merge works out full size gets the full-size result', async ({
  page,
}) => {
  const merged = await merging(page);
  const exporting = exported(page, { photoId: merged.photoId });
  await released(page, merged);
  const { width, height } = await decode(page, await exporting);
  expect([width, height]).toEqual([merged.width, merged.height]);
  expect((await shownOf(page, merged.photoId)).steps).toContain(merged.stepId);
});
