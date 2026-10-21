import {
  bodyAt,
  FACE_RUNTIME_URLS,
  type KeptFile,
  keptItem,
  standInRuntime,
} from '@photo/engine/testing';
import type { Page } from '@playwright/test';

import { expect, test } from '../fixtures';
import {
  addLayer,
  box,
  call,
  colorsAt,
  exported,
  near,
  newCanvas,
  openImage,
  photoOf,
  start,
  textOf,
} from './agent';

/*
 * Reshaping a body (docs/local-models.md): the pose model on the device
 * finds the bodies, and a body layer narrows a waist or lengthens legs.
 * The model is a stand-in that finds the bodies given (`standInRuntime`),
 * kept on the device as a past download left it, so nothing downloads; the
 * exported pixels are checked.
 */

/**
 * Puts model files where the editor keeps models (OPFS), as a past
 * download left them. (As the fixtures' own, for this item.)
 */
async function keepModels(page: Page, files: KeptFile[]) {
  await page.addInitScript((files) => {
    void (async () => {
      for (const { path, bytes, model } of files) {
        let folder = await navigator.storage.getDirectory();
        for (const name of path.slice(0, -1)) {
          folder = await folder.getDirectoryHandle(name, { create: true });
        }
        const file = await folder.getFileHandle(path[path.length - 1], {
          create: true,
        });
        const writable = await file.createWritable();
        await writable.truncate(bytes);
        await writable.write({
          type: 'write',
          position: 0,
          data: new TextEncoder().encode(model),
        });
        await writable.close();
      }
    })();
  }, files);
}

/** The pose model finds `bodies` (and no faces); its host answers nothing, counted. */
async function stubPoseModel(page: Page, bodies: number[][]) {
  await page.context().route(FACE_RUNTIME_URLS, (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      headers: { 'Access-Control-Allow-Origin': '*' },
      body: standInRuntime([], 0, bodies),
    }),
  );
  const downloads = { count: 0 };
  await page
    .context()
    .route('https://storage.googleapis.com/mediapipe-models/**', (route) => {
      downloads.count++;
      return route.fulfill({ status: 404, body: '' });
    });
  // get_scene finds the faces too, so their model is kept as well.
  await keepModels(page, [...keptItem('bodies'), ...keptItem('faces')]);
  return { downloads };
}

const BLACK = [0, 0, 0];
const WHITE = [255, 255, 255];

/** Someone in the middle: shoulders' middle at 0.5, head at 0.05, 0.9 tall. */
const BODY = bodyAt(0.5, 0.05, 0.9);
/** Their waist, three quarters of the way down the torso. */
const WAIST = 0.05 + 0.9 * (0.18 + 0.75 * 0.32);

test('finds a body and slims its waist, the picture away from it still', async ({
  page,
}) => {
  const { downloads } = await stubPoseModel(page, [BODY]);
  await start(page);
  // A black torso 80 px wide on white, opened as a photo so the body
  // layer moves it.
  await newCanvas(page, 400, 400, '#ffffff');
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#000000',
    placement: box(0.4, 0.1, 0.2, 0.8),
  });
  const torso = await exported(page);
  await openImage(page, {
    name: 'torso.png',
    mimeType: torso.mimeType,
    buffer: torso.bytes,
  });

  const scene = await call(page, 'get_scene', {
    photoId: null,
    bodies: true,
  });
  // One body, its box around its joints: in the middle, most of the height.
  const bodies = scene.bodies as {
    body: number;
    box: { x: number; width: number; height: number };
  }[];
  expect(bodies).toHaveLength(1);
  const [found] = bodies;
  expect(found.body).toBe(1);
  expect(found.box.x + found.box.width / 2).toBeCloseTo(0.5, 1);
  expect(found.box.height).toBeGreaterThan(0.7);

  const spots: [number, number][] = [
    [0.59, WAIST],
    [0.05, WAIST],
    [0.59, 0.12],
  ];
  const before = await colorsAt(page, spots);
  expect(near(before[0], BLACK, 10)).toBe(true);

  const made = await call(page, 'reshape_body', {
    photoId: null,
    body: 1,
    set: { waist: -100 },
  });
  expect(made).toMatchObject({ changed: true, settings: { waist: -100 } });
  expect(textOf(await photoOf(page))).toContain('layer:body');
  const after = await colorsAt(page, spots);
  // The waist came in: its edge is white now...
  expect(near(after[0], WHITE, 40)).toBe(true);
  // ...and away from it, beside it and up at the shoulders, nothing moved.
  expect(after[1]).toEqual(before[1]);
  expect(after[2]).toEqual(before[2]);
  expect(downloads.count).toBe(0);
});

test('longer legs move what is below the hips down', async ({ page }) => {
  await stubPoseModel(page, [BODY]);
  await start(page);
  // A black band across, near the feet.
  await newCanvas(page, 400, 400, '#ffffff');
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#000000',
    placement: box(0, 0.8, 1, 0.04),
  });
  const ground = await exported(page);
  await openImage(page, {
    name: 'ground.png',
    mimeType: ground.mimeType,
    buffer: ground.bytes,
  });
  const below: [number, number] = [0.2, 0.85];
  expect(near((await colorsAt(page, [below]))[0], WHITE, 10)).toBe(true);
  await call(page, 'reshape_body', {
    photoId: null,
    body: 1,
    set: { legs: 100 },
  });
  // The band moved down over where was white.
  expect(near((await colorsAt(page, [below]))[0], BLACK, 40)).toBe(true);
});
