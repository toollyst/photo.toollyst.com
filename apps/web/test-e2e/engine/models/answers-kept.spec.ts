import type { Page } from '@playwright/test';

import { expect, test } from '../../fixtures';
import { maskOf, selectArea, useSelection } from '../../selection/selection';
import {
  addLayer,
  box,
  call,
  exported,
  launchFile,
  photos,
  standInLaunchQueue,
  start,
} from '../agent';
import { startWithEveryModel } from './every-model';
import {
  answersSaved,
  drawn,
  failing,
  idle,
  pictureOn,
  reopened,
  savedProject,
} from './kept';

/*
 * What every model answered for a photo stays with its work and in its
 * project file (S-36; the user, 2026-12-25): opened again it is as it was
 * left, to the byte, and no model is run, on a photo that has a smaller
 * copy to draw first and on one that is small enough to have none.
 */

test.use({ diskProfile: true });
// The slowest, a sky put in with its copy, takes half a minute here.
test.describe.configure({ timeout: 120_000 });

const SMALL = [1200, 800] as const;
/** Past 2560 px: a smaller copy is drawn first, and has answers of its own. */
const LARGE = [2600, 700] as const;

/** A live mask of one shape. */
const live = (shape: Record<string, unknown>, more = {}) => ({
  mask: 'area',
  maskSelection: { parts: [{ op: 'add', shape }], feather: 0, invert: false },
  ...more,
});

/** A live mask of the subject for a layer, looked for in what it draws. */
const byWhatItDraws = (photoId: string, layer: string) => ({
  photoId,
  kind: 'subject',
  how: 'replace',
  layerId: layer,
  mask: layer,
  follows: true,
  xy: null,
  tolerance: null,
  contiguous: null,
  range: null,
  colors: null,
  strokes: null,
  channel: null,
  people: null,
});

type Made = (page: Page, photoId: string, other: string) => Promise<unknown>;

/** What is done to the photo, and the least each model is run for it. */
const CASES: Record<
  string,
  {
    made: Made;
    runs: Record<string, number>;
    other?: true;
    /** Its larger photo, where drawing it takes long. */
    large?: readonly [number, number];
  }
> = {
  'masks of the subject, the sky, depth, a thing in a box and at a point, and people, with a face and a body reshaped':
    {
      async made(page, photoId) {
        await call(page, 'reshape_face', {
          photoId,
          face: 1,
          set: { width: -60 },
        });
        await call(page, 'reshape_body', {
          photoId,
          body: 1,
          set: { waist: -40 },
        });
        const THING = { x: 0.5, y: 0.3, width: 0.25, height: 0.5 };
        const masks = [
          { mask: 'subject', maskFeather: 2 },
          live({ kind: 'sky' }, { maskFeather: 1 }),
          live({ kind: 'depth', near: 10, far: 60, feather: 15 }),
          live({ kind: 'object', rect: THING }),
          live({ kind: 'object', rect: THING, at: { x: 0.62, y: 0.55 } }),
          live({ kind: 'people', person: null, parts: ['hair', 'clothes'] }),
        ];
        for (const [i, mask] of masks.entries()) {
          const exposure = i % 2 ? 12 : -12;
          await addLayer(page, 'layer:adjust', { exposure, ...mask });
        }
      },
      runs: {
        faces: 1,
        bodies: 1,
        subject: 1,
        sky: 1,
        depth: 1,
        encoder: 1,
        decoder: 2,
        people: 1,
      },
    },
  'colors put in, blurred by depth, two places erased and the background blurred':
    {
      async made(page) {
        await addLayer(page, 'layer:colorize', { saturation: 10 });
        await addLayer(page, 'layer:blur', { method: 'depth', radius: 0.5 });
        const stroke = (x: number) => ({
          points: [x, 0.2, x + 0.1, 0.2],
          size: 6,
          color: '#000000',
        });
        await addLayer(page, 'layer:inpaint', {
          fill: 'model',
          mask: 'brush',
          maskStrokes: [stroke(0.1), stroke(0.4)],
        });
        await addLayer(page, 'layer:cutout', { background: 'blur', blur: 20 });
      },
      runs: { colorize: 1, depth: 1, erase: 2, subject: 1 },
    },
  'more pixels, framed as a product': {
    async made(page) {
      await addLayer(page, 'layer:upscale', { factor: '2' });
      await addLayer(page, 'layer:framing', {});
    },
    runs: { upscale: 1, subject: 1 },
  },
  'a sky put in': {
    other: true,
    large: [2600, 300],
    made: (page, photoId, other) =>
      call(page, 'replace_sky', {
        photoId,
        sky: other,
        settings: { lighting: 60 },
      }),
    runs: { sky: 1 },
  },
  'noise taken out on a layer with a masked step': {
    other: true,
    async made(page, photoId, other) {
      const at = box(0.05, 0.5, 0.45, 0.45);
      const { layerId: on } = await pictureOn(page, photoId, other, at);
      await addLayer(page, 'layer:denoise', { strength: 80 }, on, photoId);
      const mask = { mask: 'subject', saturation: 60 };
      await addLayer(page, 'layer:adjust', mask, on, photoId);
    },
    runs: { denoise: 1, subject: 1 },
  },
  'a layer of a picture and a change to it, cut out by what it draws': {
    other: true,
    async made(page, photoId, other) {
      const at = box(0.05, 0.05, 0.6, 0.6);
      const { layerId: on } = await pictureOn(page, photoId, other, at);
      await addLayer(page, 'layer:adjust', { exposure: 15 }, on, photoId);
      await call(page, 'select_area', byWhatItDraws(photoId, on));
    },
    runs: { subject: 1 },
  },
};

for (const [said, each] of Object.entries(CASES)) {
  const { made, runs: least, other, large = LARGE } = each;
  for (const size of [SMALL, large]) {
    test(`${said}: a work of ${size.join(' × ')} opened again runs no model`, async ({
      page,
    }) => {
      const model = await startWithEveryModel(page);
      const { photoId, bytes, runs } = await drawn(page, model, size, made, {
        other,
      });
      for (const [name, count] of Object.entries(least)) {
        expect(runs[name] ?? 0, name).toBeGreaterThanOrEqual(count);
      }
      await answersSaved(page, photoId, 1);
      await reopened(page);
      expect(await failing(page, photoId)).toEqual([]);
      const again = await exported(page, { photoId });
      expect(model.runs).toEqual(runs);
      expect(Buffer.compare(again.bytes, bytes)).toBe(0);
    });
  }

  test(`${said}: a project file opened again runs no model`, async ({
    page,
  }) => {
    await page.addInitScript(() =>
      localStorage.setItem('toollyst:works', 'off'),
    );
    await standInLaunchQueue(page);
    const model = await startWithEveryModel(page);
    const { bytes, runs } = await drawn(page, model, SMALL, made, { other });
    const project = await savedProject(page);
    // Nothing is remembered but the file.
    await start(page);
    expect(await photos(page)).toHaveLength(0);
    await launchFile(page, project);
    await idle(page);
    expect(await failing(page, null)).toEqual([]);
    const again = await exported(page);
    expect(model.runs).toEqual(runs);
    expect(Buffer.compare(again.bytes, bytes)).toBe(0);
  });
}

/** What lies under a selection whose edge is found again, on a photo then cropped. */
const UNDER: Record<string, (page: Page) => Promise<unknown>> = {
  'a layer a model masks': (page) =>
    addLayer(page, 'layer:adjust', { exposure: 40, mask: 'subject' }),
  'noise a model took out': (page) =>
    addLayer(page, 'layer:denoise', { strength: 80 }),
};
for (const [said, under] of Object.entries(UNDER)) {
  test(`a selection found again over ${said}, the photo cropped, runs no model when its work is opened again`, async ({
    page,
  }) => {
    const model = await startWithEveryModel(page);
    const { photoId } = await drawn(page, model, SMALL, async (page) => {
      await under(page);
      const area = box(0.15, 0.1, 0.7, 0.8);
      await addLayer(page, 'layer:crop', { aspect: 'free', area });
    });
    await selectArea(page, { kind: 'ellipse', xy: [0.3, 0.2, 0.5, 0.6] });
    await useSelection(page, { action: 'refine', refine: { radius: 3 } });
    const first = await maskOf(page);
    const runs = { ...model.runs };
    expect(Object.keys(runs).length).toBeGreaterThan(0);
    await answersSaved(page, photoId, 1);
    await reopened(page);
    expect((await maskOf(page))?.digest).toBe(first?.digest);
    expect(model.runs).toEqual(runs);
  });
}
