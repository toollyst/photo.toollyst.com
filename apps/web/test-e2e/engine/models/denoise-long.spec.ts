import type { Page } from '@playwright/test';
import { expect, stubDenoiseModel, test } from '../../fixtures';
import { addLayer, newCanvas, setValues, start } from '../agent';
import { LONG_RUNNING } from '../gpu-gates';

/*
 * Denoise is a long layer (the user, 2026-10-26: "긴 작업으로"; one of
 * G5's exceptions, `LONG_RUNNING`): on a 24 MP photo the 2048 px preview comes
 * first, then full size in the background, its tiles told as they are done
 * to the stage and to an agent waiting on it. A value change stops the
 * full-size pass and starts it again; a layer added above lets it carry
 * on; an export waits for it, with progress. The model is the stand-in (a
 * 5×5 box blur a tile, a little wait each), kept on the device.
 */

/** 24 MP, as G5 measures: 117 tiles of 512 at full size, 15 at the 2048 px preview. */
const WIDTH = 6000;
const HEIGHT = 4000;
/** More tiles than the preview has: the full-size pass. */
const FULL = 100;

type Progress = { done: number; total: number; message: string | null };
type CallProgress = { done: number; total?: number; message?: string };
type Client = {
  photoProgress(photoId: string): Progress | null;
  startCall(name: string, args: unknown, mode: string): number;
  callResult(call: number): Promise<unknown>;
  callProgress(call: number): CallProgress[];
};

/** How far the photo's long layer is, as the stage shows it. */
const progressOf = (page: Page, photoId: string) =>
  page.evaluate(
    (id) =>
      (window as unknown as { __photoE2E: Client }).__photoE2E.photoProgress(
        id,
      ),
    photoId,
  );

/** Waits until the full-size pass has laid at least `tiles`; that progress. */
async function fullSizeAt(page: Page, photoId: string, tiles: number) {
  let seen: Progress | null = null;
  await expect
    .poll(
      async () => {
        seen = await progressOf(page, photoId);
        return !!seen && seen.total > FULL && seen.done >= tiles;
      },
      { timeout: 120_000, intervals: [50] },
    )
    .toBe(true);
  return seen as unknown as Progress;
}

/** A 24 MP canvas with denoise on it; their ids. */
async function denoised(page: Page) {
  await stubDenoiseModel(page);
  await start(page);
  const photoId = await newCanvas(page, WIDTH, HEIGHT, '#808080', 'noisy');
  const { stepId } = await addLayer(page, 'layer:denoise');
  return { photoId, stepId: stepId as string };
}

test.describe.configure({ timeout: 240_000 });

test('the preview comes first, then full size tells its tiles as they are done', async ({
  page,
}) => {
  expect(LONG_RUNNING.denoise).toBeDefined();
  const { photoId } = await denoised(page);
  const seen: Progress[] = [];
  await expect
    .poll(
      async () => {
        const now = await progressOf(page, photoId);
        if (now) seen.push(now);
        return !!now && now.total > FULL && now.done >= now.total - 1;
      },
      { timeout: 180_000, intervals: [50] },
    )
    .toBe(true);
  // The preview's few tiles first, then the full-size pass's many.
  const preview = seen.findIndex(({ total }) => total <= FULL);
  const full = seen.findIndex(({ total }) => total > FULL);
  expect(preview).toBeGreaterThanOrEqual(0);
  expect(full).toBeGreaterThan(preview);
  const pass = seen.slice(full);
  expect(pass.every(({ total }) => total === pass[0].total)).toBe(true);
  // It counts up, tile by tile, saying what it is doing.
  for (let i = 1; i < pass.length; i++) {
    expect(pass[i].done).toBeGreaterThanOrEqual(pass[i - 1].done);
  }
  expect(new Set(pass.map(({ done }) => done)).size).toBeGreaterThan(3);
  expect(pass[0].message).toBe('Reducing noise…');
});

test('a value change stops the full-size pass and starts it again', async ({
  page,
}) => {
  const { photoId, stepId } = await denoised(page);
  const before = await fullSizeAt(page, photoId, 20);
  await setValues(page, stepId, { strength: 50 });
  // The pass for 50 % starts from its first tile.
  await expect
    .poll(
      async () => {
        const now = await progressOf(page, photoId);
        return !!now && now.total > FULL && now.done < before.done;
      },
      { timeout: 120_000, intervals: [50] },
    )
    .toBe(true);
});

test('a layer added above lets the full-size pass carry on', async ({
  page,
}) => {
  const { photoId } = await denoised(page);
  const before = await fullSizeAt(page, photoId, 20);
  await addLayer(page, 'layer:grain', { amount: 10, size: 1, color: false });
  // It never starts again: it counts on from where it was to its end.
  const after: number[] = [];
  await expect
    .poll(
      async () => {
        const now = await progressOf(page, photoId);
        if (now && now.total > FULL) after.push(now.done);
        return (after.at(-1) ?? 0) >= before.total - 1;
      },
      { timeout: 180_000, intervals: [50] },
    )
    .toBe(true);
  expect(Math.min(...after)).toBeGreaterThanOrEqual(before.done);
});

test('an export while it works waits for it, telling the agent its tiles', async ({
  page,
}) => {
  const { photoId } = await denoised(page);
  await fullSizeAt(page, photoId, 5);
  const call = await page.evaluate(
    (id) =>
      (window as unknown as { __photoE2E: Client }).__photoE2E.startCall(
        'export',
        { photoId: id, saveFor: 'small', format: null },
        'ask',
      ),
    photoId,
  );
  const result = (await page.evaluate(
    (started) =>
      (window as unknown as { __photoE2E: Client }).__photoE2E.callResult(
        started,
      ),
    call,
  )) as { isError?: boolean; content: { type: string }[] };
  expect(result.isError).toBeFalsy();
  expect(result.content[0].type).toBe('resource');
  const told = await page.evaluate(
    (started) =>
      (window as unknown as { __photoE2E: Client }).__photoE2E.callProgress(
        started,
      ),
    call,
  );
  const tiles = told.filter(({ total }) => (total ?? 0) > FULL);
  expect(tiles.length).toBeGreaterThan(3);
  // Only ever up (MCP's rule), to the last tile before the file came.
  for (let i = 1; i < told.length; i++) {
    expect(told[i].done).toBeGreaterThan(told[i - 1].done);
  }
  const end = tiles.at(-1) as CallProgress;
  expect(end.done).toBe(end.total);
  expect(end.message).toBe('Reducing noise…');
});
