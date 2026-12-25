import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures';
import {
  addLayer,
  call,
  colorsAt,
  openImage,
  type Point,
  setValues,
  start,
} from './agent';
import { LONG_RUNNING } from './gpu-gates';
import {
  COPY_TILES,
  FULL_TILES,
  HEIGHT,
  limitMemory,
  noiseModel,
  noisyPhoto,
  type Progress,
  progressOf,
  WIDTH,
} from './noise';

/*
 * AI noise reduction is a long layer (the user, 2026-10-26: "긴 작업으로";
 * G5's one exception, `LONG_RUNNING`): on a 24 MP photo the 2048 px copy
 * comes first, then full size in the background, its tiles told as they are
 * done to the stage and to an agent waiting on it. What the model drew is
 * kept (S-14): another strength, a change over it, off and on again, an
 * undo or a proposal looked at send it nothing twice, and one stopped goes
 * on where it was. An export waits for it, with progress.
 */

const ALL = COPY_TILES + FULL_TILES;

type CallProgress = { done: number; total?: number; message?: string };
type Client = {
  startCall(name: string, args: unknown, mode: string): number;
  callResult(call: number): Promise<unknown>;
  callProgress(call: number): CallProgress[];
};

/** Waits until at least `tiles` of all are done; that progress. */
async function doneAt(page: Page, photoId: string, tiles: number) {
  let seen: Progress | null = null;
  await expect
    .poll(
      async () => {
        seen = await progressOf(page, photoId);
        return (seen?.done ?? 0) >= tiles;
      },
      { timeout: 120_000, intervals: [50] },
    )
    .toBe(true);
  return seen as unknown as Progress;
}

/** A 24 MP photo with the noise model on it; their ids. */
async function cleaned(page: Page) {
  await start(page);
  const photoId = await openImage(page, noisyPhoto());
  const { stepId } = await addLayer(page, 'layer:denoise');
  return { photoId, stepId: stepId as string };
}

const idle = (page: Page) =>
  expect(page.locator('[aria-busy="true"]')).toHaveCount(0, {
    timeout: 180_000,
  });

/** Neighbours whose blues tell the noise: 68 and 188 in the photo, 128 without it. */
const pairsOf = (width: number, at: number[]): Point[] =>
  [0.2, 0.5, 0.8].flatMap((y) =>
    at.flatMap((x): Point[] => {
      const pixel = Math.floor(x * width);
      return [
        [(pixel + 0.5) / width, y],
        [(pixel + 1.5) / width, y],
      ];
    }),
  );
const PAIRS = pairsOf(WIDTH, [0.31]);

test.describe.configure({ timeout: 300_000 });

test('the copy comes first, then full size, told as its tiles are done and how long is left', async ({
  page,
}) => {
  expect(LONG_RUNNING.denoise).toBeDefined();
  const { tiles } = await noiseModel(page);
  const { photoId } = await cleaned(page);
  const seen: Progress[] = [];
  await expect
    .poll(
      async () => {
        const now = await progressOf(page, photoId);
        if (now) seen.push(now);
        return !now && seen.length > 0;
      },
      { timeout: 180_000, intervals: [50] },
    )
    .toBe(true);
  // One count over both, from the first to the last, only ever up.
  expect(new Set(seen.map(({ total }) => total))).toEqual(new Set([ALL]));
  for (let i = 1; i < seen.length; i++) {
    expect(seen[i].done).toBeGreaterThanOrEqual(seen[i - 1].done);
  }
  expect(new Set(seen.map(({ done }) => done)).size).toBeGreaterThan(8);
  // Its model is opened first, and then it is at work.
  const atWork = seen.filter(({ done }) => done > 0);
  expect(new Set(atWork.map(({ message }) => message))).toEqual(
    new Set(['Reducing noise…']),
  );
  // How long is left can't be told by the first tile alone.
  expect(seen.find(({ done }) => done === 0)?.left).toBeUndefined();
  const told = seen.filter(({ done }) => done > 3 && done < ALL - 3);
  expect(told.every(({ left }) => (left ?? -1) >= 0)).toBe(true);
  // The copy's tiles, which lie far apart, then the photo's.
  expect(tiles).toHaveLength(ALL);
  const apart = (from: number) => Math.abs(tiles[from + 1].x - tiles[from].x);
  expect(apart(0)).toBeGreaterThan(0.15);
  expect(apart(COPY_TILES)).toBeLessThan(0.1);
  await idle(page);
  const [one, two] = await colorsAt(page, PAIRS);
  expect(Math.abs(one[2] - two[2])).toBeLessThan(8);
});

test('another strength, a change over it, off and on again and an undo give the model nothing twice', async ({
  page,
}) => {
  const model = await noiseModel(page, { each: 10 });
  const { photoId, stepId } = await cleaned(page);
  await doneAt(page, photoId, 30);
  await setValues(page, stepId, { strength: 50 });
  await addLayer(page, 'layer:adjust', { exposure: 10 });
  const after = await progressOf(page, photoId);
  expect(after?.done).toBeGreaterThanOrEqual(30);
  // Off: no more tiles go out than were on their way.
  await call(page, 'set_hidden', { photoId, id: stepId, hidden: true });
  await expect
    .poll(async () => {
      const before = model.tiles.length;
      await page.waitForTimeout(400);
      return model.tiles.length - before;
    })
    .toBe(0);
  expect(model.tiles.length).toBeLessThan(ALL);
  await idle(page);
  await call(page, 'undo', { photoId, redo: false });
  await idle(page);
  expect(model.tiles).toHaveLength(ALL);
  // All there: nothing more, whatever is done with it.
  await setValues(page, stepId, { strength: 80 });
  await idle(page);
  await call(page, 'set_hidden', { photoId, id: stepId, hidden: true });
  await idle(page);
  await call(page, 'set_hidden', { photoId, id: stepId, hidden: false });
  await idle(page);
  await call(page, 'copy_to_all_photos', { photoId, action: 'auto' });
  await idle(page);
  expect(model.tiles).toHaveLength(ALL);
});

test('strength mixes the model’s picture with the photo, half and half at 50', async ({
  page,
}) => {
  const model = await noiseModel(page);
  await start(page);
  await openImage(page, noisyPhoto(1200, 800));
  const { stepId } = await addLayer(page, 'layer:denoise', { strength: 0 });
  const at = pairsOf(1200, [0.13, 0.52, 0.9]);
  const was = await colorsAt(page, at);
  expect(model.tiles).toHaveLength(0);
  await setValues(page, stepId as string, { strength: 100 });
  const clean = await colorsAt(page, at);
  await setValues(page, stepId as string, { strength: 50 });
  const half = await colorsAt(page, at);
  for (const [i, color] of half.entries()) {
    for (const c of [0, 1, 2]) {
      const mixed = (was[i][c] + clean[i][c]) / 2;
      expect(Math.abs(color[c] - mixed)).toBeLessThanOrEqual(1);
    }
    expect(Math.abs(clean[i][2] - was[i][2])).toBeGreaterThan(40);
    // Its color, over a wide area, is the photo's own.
    expect(Math.abs(clean[i][0] - was[i][0])).toBeLessThan(3);
  }
  expect(model.tiles).toHaveLength(6);
});

test.describe('with little memory', () => {
  /** Another strength twice, the budget long past; and nothing goes to the model again. */
  const again = async (
    page: Page,
    model: Awaited<ReturnType<typeof noiseModel>>,
  ) => {
    const { stepId } = await cleaned(page);
    await idle(page);
    expect(model.tiles).toHaveLength(ALL);
    await limitMemory(page, 40 * 1024 * 1024);
    await page.waitForTimeout(1500);
    for (const strength of [60, 30]) {
      await setValues(page, stepId, { strength });
      await idle(page);
    }
    const [one, two] = await colorsAt(page, PAIRS);
    expect(Math.abs(one[2] - two[2])).toBeGreaterThan(70);
    expect(model.tiles).toHaveLength(ALL);
  };

  test.describe('and room on the disk', () => {
    // More of it than a private window has on a small machine.
    test.use({ diskProfile: true });
    test('it goes there and comes back, not to the model again', async ({
      page,
    }) => {
      await again(page, await noiseModel(page));
    });
  });

  test('and no room on the disk either, what the photo uses stays', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      navigator.storage.estimate = async () => ({ quota: 1, usage: 1 });
    });
    await again(page, await noiseModel(page));
  });
});

test('a cutout over it looks once at each size, not at every tile', async ({
  page,
}) => {
  const model = await noiseModel(page, { also: ['cutout'], each: 5 });
  await start(page);
  // A noise the copy has too: a picture that comes out of the model as it
  // went in is not looked at again.
  const photoId = await openImage(
    page,
    noisyPhoto(WIDTH, HEIGHT, 'coarse.png', 3),
  );
  await addLayer(page, 'layer:cutout');
  await idle(page);
  const before = model.others.length;
  const { stepId } = await addLayer(page, 'layer:denoise');
  await doneAt(page, photoId, 10);
  expect(model.others.length - before).toBe(0);
  await idle(page);
  expect(model.others.length - before).toBe(2);
  await setValues(page, stepId as string, { strength: 60 });
  await idle(page);
  expect(model.others.length - before).toBe(4);
  expect(model.tiles).toHaveLength(ALL);
});

test('an export while it works waits for it, telling the agent its tiles', async ({
  page,
}) => {
  await noiseModel(page);
  const { photoId } = await cleaned(page);
  await doneAt(page, photoId, 5);
  const started = await page.evaluate(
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
    started,
  )) as { isError?: boolean; content: { type: string }[] };
  expect(result.isError).toBeFalsy();
  expect(result.content[0].type).toBe('resource');
  const told = await page.evaluate(
    (started) =>
      (window as unknown as { __photoE2E: Client }).__photoE2E.callProgress(
        started,
      ),
    started,
  );
  expect(told.length).toBeGreaterThan(3);
  // Only ever up (MCP's rule), to the last tile before the file came.
  for (let i = 1; i < told.length; i++) {
    expect(told[i].done).toBeGreaterThan(told[i - 1].done);
  }
  const last = told.findLast(({ message }) => message === 'Reducing noise…');
  expect(last?.done).toBe(last?.total);
});
