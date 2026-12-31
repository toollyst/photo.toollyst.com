import type { Page } from '@playwright/test';

import { expect, type TestFile, test } from '../fixtures';
import {
  addLayer,
  call,
  type Exported,
  exported,
  launchFile,
  openImage,
  setValues,
  standInLaunchQueue,
  start,
  undo,
} from './agent';
import { openFromDisk } from './files/on-disk';
import { startWithEveryModel } from './models/every-model';
import { answersSaved, idle, reopened, savedProject } from './models/kept';
import { rgbPng } from './models/noise';

/*
 * What the erase model draws is soft up close: the photo's own texture goes
 * over it (`detail`, S-47). On a gray road with grain, a red thing on it;
 * the model stands in with the mean of what is round the hole, smooth.
 */

const [W, H] = [1500, 1000];
/** The red thing, in pixels of the first size. */
const THING = { x: 560, y: 380, width: 300, height: 240 };

function road(width = W, height = H): TestFile {
  const by = width / W;
  const pixels = Buffer.alloc((1 + width * 3) * height);
  let seed = 5;
  for (let y = 0; y < height; y++) {
    let at = y * (1 + width * 3) + 1;
    for (let x = 0; x < width; x++) {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      const gray = 100 + (y / height) * 40 + ((seed >> 16) % 48);
      const isThing =
        x >= THING.x * by &&
        x < (THING.x + THING.width) * by &&
        y >= THING.y * by &&
        y < (THING.y + THING.height) * by;
      const rgb = isThing ? [220, 30, 30] : [gray, gray, gray];
      for (const value of rgb) pixels[at++] = value;
    }
  }
  return rgbPng('road.png', width, height, pixels);
}

/** The thing and a little round it, 0–1. */
const ROUND = {
  x: (THING.x - 8) / W,
  y: (THING.y - 8) / H,
  width: (THING.width + 16) / W,
  height: (THING.height + 16) / H,
};
/** Inside where it was, and as much of the road beside it. */
const INSIDE = {
  x: (THING.x + 20) / W,
  y: (THING.y + 20) / H,
  width: 260 / W,
  height: 200 / H,
};
const BESIDE = { ...INSIDE, x: 60 / W };

type Box = typeof ROUND;

/** As the agent says a box. */
const said = ({ x, y, width, height }: Box) => [x, y, width, height];

/** In a box of a picture: how much neighbors differ, its mean, and how red its reddest pixel is. */
const seenIn = (page: Page, { base64, mimeType }: Exported, box: Box) =>
  page.evaluate(
    async ({ data, type, box }) => {
      const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
      const bitmap = await createImageBitmap(new Blob([bytes], { type }));
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      const context = canvas.getContext(
        '2d',
      ) as OffscreenCanvasRenderingContext2D;
      context.drawImage(bitmap, 0, 0);
      const [x, y, width, height] = [
        box.x * bitmap.width,
        box.y * bitmap.height,
        box.width * bitmap.width,
        box.height * bitmap.height,
      ].map(Math.round);
      const pixels = context.getImageData(x, y, width, height).data;
      let [rough, sum, count, red] = [0, 0, 0, 0];
      for (let at = 4; at < pixels.length; at += 4) {
        red = Math.max(red, pixels[at] - pixels[at + 1]);
        sum += pixels[at + 1];
        count++;
        if ((at / 4) % width)
          rough += Math.abs(pixels[at + 1] - pixels[at - 3]);
      }
      return { rough: rough / count, mean: sum / count, red };
    },
    { data: base64, type: mimeType, box },
  );

/** What a picture shows where the thing was, and beside it. */
async function seen(page: Page, file?: Exported) {
  const picture = file ?? (await exported(page, {}));
  return {
    inside: await seenIn(page, picture, INSIDE),
    beside: await seenIn(page, picture, BESIDE),
    all: await seenIn(page, picture, ROUND),
  };
}

const erase = (page: Page) =>
  call(page, 'retouch', {
    photoId: null,
    kind: 'remove',
    strokes: null,
    box: said(ROUND),
    stepId: null,
    by: null,
  });

test('what is erased has the grain of the road round it, in its light, and nothing of the thing', async ({
  page,
}) => {
  const { runs } = await startWithEveryModel(page, { items: ['erase'] });
  await openImage(page, road());
  const { stepId } = await erase(page);
  const { inside, beside, all } = await seen(page);
  expect(runs.erase).toBe(1);
  expect(inside.rough / beside.rough).toBeGreaterThan(0.8);
  expect(inside.rough / beside.rough).toBeLessThan(1.2);
  expect(all.red).toBeLessThan(12);

  // None of it is the drawing alone, and the model isn't run again for it.
  await setValues(page, stepId as string, null, { 'layer.detail': 0 });
  const bare = await exported(page, {});
  const smooth = await seen(page, bare);
  expect(smooth.inside.rough).toBeLessThan(beside.rough * 0.2);
  expect(Math.abs(smooth.inside.mean - inside.mean)).toBeLessThan(2);
  expect(runs.erase).toBe(1);
  // One step back, and it is there again to the byte.
  await undo(page);
  expect((await seen(page)).inside).toEqual(inside);
  expect(runs.erase).toBe(1);

  // A fill made before it was there says nothing of it: the drawing alone.
  await undo(page);
  await addLayer(page, 'layer:inpaint', {
    fill: 'model',
    pieces: true,
    mask: 'rect',
    maskArea: ROUND,
  });
  const old = await exported(page, {});
  expect((await seen(page, old)).inside.rough).toBeLessThan(beside.rough * 0.2);
});

test('where a thing was moved from has it too', async ({ page }) => {
  const { runs } = await startWithEveryModel(page, { items: ['erase'] });
  await openImage(page, road());
  const { stepId } = await call(page, 'retouch', {
    photoId: null,
    kind: 'move',
    strokes: null,
    box: said(ROUND),
    stepId: null,
    by: [-0.3, 0.25],
  });
  const now = await seen(page);
  expect(runs.erase).toBe(1);
  expect(now.inside.rough / now.beside.rough).toBeGreaterThan(0.8);
  expect(now.all.red).toBeLessThan(12);
  await setValues(page, stepId as string, null, { 'layer.detail': 0 });
  const smooth = await seen(page);
  expect(smooth.inside.rough).toBeLessThan(smooth.beside.rough * 0.2);
  expect(runs.erase).toBe(1);
});

test('a wire erased piece by piece has it all along', async ({ page }) => {
  test.setTimeout(60_000);
  await startWithEveryModel(page, { items: ['erase'] });
  // Each piece's surroundings are larger than what the model draws.
  await openImage(page, road(3000, 2000));
  const y = 0.12;
  await call(page, 'retouch', {
    photoId: null,
    kind: 'remove',
    strokes: [{ points: [0.02, y, 0.98, y], size: 1.6, from: null }],
    box: null,
    stepId: null,
    by: null,
  });
  const file = await exported(page, {});
  const line = (x: number, at: number) => ({
    x,
    y: at,
    width: 0.2,
    height: 0.01,
  });
  for (const x of [0.05, 0.4, 0.75]) {
    const on = await seenIn(page, file, line(x, y - 0.005));
    const off = await seenIn(page, file, line(x, y + 0.1));
    expect(on.rough / off.rough, `at ${x}`).toBeGreaterThan(0.7);
    expect(on.rough / off.rough, `at ${x}`).toBeLessThan(1.3);
  }
});

test('what is as small as the model draws it stays as it was drawn', async ({
  page,
}) => {
  const { runs } = await startWithEveryModel(page, { items: ['erase'] });
  await openImage(page, road());
  const { stepId } = await call(page, 'retouch', {
    photoId: null,
    kind: 'remove',
    strokes: null,
    box: [0.1, 0.1, 0.1, 0.1],
    stepId: null,
    by: null,
  });
  const drawn = await exported(page, {});
  await setValues(page, stepId as string, null, { 'layer.detail': 0 });
  const bare = await exported(page, {});
  expect(Buffer.compare(bare.bytes, drawn.bytes)).toBe(0);
  expect(runs.erase).toBe(1);
});

test.describe('on the disk', () => {
  test.use({ diskProfile: true });

  test('a project file has the places with it, and opens to the byte as it was', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await page.addInitScript(() =>
      localStorage.setItem('toollyst:works', 'off'),
    );
    await standInLaunchQueue(page);
    const { runs } = await startWithEveryModel(page, { items: ['erase'] });
    await openImage(page, road());
    await erase(page);
    await idle(page);
    const made = await exported(page, {});
    const project = await savedProject(page);
    expect(project.buffer.includes('answers/quilt-')).toBe(true);
    await start(page);
    await launchFile(page, project);
    await idle(page);
    expect(Buffer.compare((await exported(page, {})).bytes, made.bytes)).toBe(
      0,
    );
    expect(runs.erase).toBe(1);
  });

  test('a large photo and its smaller copy are of the same places, and stay so when it is opened again', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const { runs } = await startWithEveryModel(page, { items: ['erase'] });
    const photoId = await openFromDisk(page, road(3000, 2000));
    await idle(page);
    await erase(page);
    await idle(page);
    const made = await exported(page, {});
    // The copy's drawing and the photo's own, and a quilt for each.
    const kept = Object.keys(await answersSaved(page, photoId, 4));
    const quilts = kept.filter((key) => key.startsWith('quilt-'));
    expect(quilts).toHaveLength(2);
    const [one, two] = await page.evaluate(
      async ([id, keys]) => {
        const root = await navigator.storage.getDirectory();
        let folder = await root.getDirectoryHandle('works');
        for (const name of [id, 'answers']) {
          folder = await folder.getDirectoryHandle(name as string);
        }
        return Promise.all(
          (keys as string[]).map(async (key) => {
            const file = await (await folder.getFileHandle(key)).getFile();
            return [...new Uint8Array(await file.arrayBuffer())].join(' ');
          }),
        );
      },
      [photoId, quilts] as const,
    );
    expect(one.length).toBeGreaterThan(1000);
    expect(two === one).toBe(true);
    const ran = runs.erase;
    await reopened(page);
    expect(Buffer.compare((await exported(page, {})).bytes, made.bytes)).toBe(
      0,
    );
    expect(runs.erase).toBe(ran);
  });
});
