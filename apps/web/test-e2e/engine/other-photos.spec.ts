import type { Page } from '@playwright/test';

import { expect, solidPhoto, test } from '../fixtures';
import {
  addLayer,
  box,
  call,
  colorsAt,
  exported,
  openImage,
  photoOf,
  refused,
  start,
  undo,
} from './agent';

/*
 * A photo placed on another, in every way it can sit in its box, and what
 * follows when either changes. The software adapter once took minutes to
 * compile the shader that places it (a loop reading two halves on every
 * turn), and the page hung till it had: these hang again if it does.
 */

type RGB = [number, number, number];
const PHOTO: RGB = [220, 120, 60];
const BLUE: RGB = [20, 90, 220];
const MIDDLE: [number, number] = [0.5, 0.5];
const CORNER: [number, number] = [0.05, 0.05];

const WAYS: Record<string, Record<string, unknown>> = {
  whole: { fit: 'contain' },
  'filling its box': { fit: 'cover' },
  stretched: { fit: 'stretch' },
  turned: { placement: { ...box(0.3, 0.3, 0.4, 0.4), rotation: 30 } },
  'in perspective': {
    placement: {
      ...box(0.3, 0.3, 0.4, 0.4),
      corners: [
        [0, 0],
        [1, 0.1],
        [1, 1],
        [0, 0.9],
      ],
    },
  },
};

for (const [way, values] of Object.entries(WAYS)) {
  test(`another photo is placed ${way}, shrunk between two of its halves`, async ({
    page,
  }) => {
    await start(page);
    // Larger than its box, so it is read from its halves.
    await openImage(page, solidPhoto('logo.png', 700, 700, BLUE));
    const main = await openImage(
      page,
      solidPhoto('photo.png', 320, 200, PHOTO),
    );
    await addLayer(page, 'layer:image', values, null, main);
    expect(await colorsAt(page, [MIDDLE, CORNER], main)).toEqual([BLUE, PHOTO]);
  });
}

test('a photo placed on another follows what is done to it', async ({
  page,
}) => {
  await start(page);
  const logo = await openImage(page, solidPhoto('logo.png', 40, 40, BLUE));
  const main = await openImage(page, solidPhoto('photo.png', 320, 200, PHOTO));
  await addLayer(page, 'layer:image', null, null, main);
  expect(await colorsAt(page, [MIDDLE], main)).toEqual([BLUE]);
  const { stepId } = await addLayer(
    page,
    'layer:fill',
    { color: '#ffffff' },
    null,
    logo,
  );
  expect(await colorsAt(page, [MIDDLE, CORNER], main)).toEqual([
    [255, 255, 255],
    PHOTO,
  ]);
  await call(page, 'set_values', {
    photoId: logo,
    stepId,
    values: null,
    props: { 'layer.color': '#000000' },
  });
  expect(await colorsAt(page, [MIDDLE], main)).toEqual([[0, 0, 0]]);
});

/**
 * Photos each showing the next, the last showing the first. No edit makes such a loop; the first's redo closes it. `turn`
 * starts it at another photo, so they are made in another order.
 */
async function loop(page: Page, colors: RGB[], turn = 0) {
  const ids: string[] = [];
  for (const [i, color] of colors.entries()) {
    ids.push(await openImage(page, solidPhoto(`${i}.png`, 80, 80, color)));
  }
  const from = (k: number) => (k + turn) % ids.length;
  const show = (k: number) =>
    addLayer(
      page,
      'layer:image',
      { photos: [ids[from(k + 1)]], fit: 'stretch', placement: HALF },
      null,
      ids[from(k)],
    );
  await show(0);
  await undo(page, ids[from(0)]);
  for (let k = 1; k < ids.length; k++) await show(k);
  await undo(page, ids[from(0)], true);
  return ids;
}

const HALF = box(0.25, 0.25, 0.5, 0.5);
const GREEN: RGB = [30, 160, 70];

test('two photos placed on each other are both made, not waited on for ever', async ({
  page,
}) => {
  await start(page);
  const a = await openImage(page, solidPhoto('a.png', 40, 40, BLUE));
  const b = await openImage(page, solidPhoto('b.png', 320, 200, PHOTO));
  await addLayer(page, 'layer:image', { photos: [a] }, null, b);
  expect(await colorsAt(page, [MIDDLE], b)).toEqual([BLUE]);
  // An edit may not close the loop; a redo does.
  await undo(page, b);
  await addLayer(page, 'layer:image', { photos: [b] }, null, a);
  await undo(page, b, true);
  expect(await colorsAt(page, [CORNER], a)).toEqual([BLUE]);
  expect(await colorsAt(page, [CORNER], b)).toEqual([PHOTO]);
});

for (const [many, colors] of [
  ['two', [BLUE, PHOTO]],
  ['three', [BLUE, PHOTO, GREEN]],
] as const) {
  test(`${many} photos that show each other make the same files, however they came to and however often`, async ({
    page,
  }) => {
    await start(page);
    const files = async (ids: string[]) => {
      const made: string[] = [];
      for (const photoId of ids) {
        made.push((await exported(page, { photoId })).base64);
      }
      return made;
    };
    const ids = await loop(page, [...colors]);
    const first = await files(ids);
    expect(await files(ids)).toEqual(first);
    expect(await files(ids)).toEqual(first);
    for (let turn = 1; turn < colors.length; turn++) {
      expect(await files(await loop(page, [...colors], turn))).toEqual(first);
    }
  });
}

test('the layers of a loop say they are not drawn and why, and are once it is broken', async ({
  page,
}) => {
  await start(page);
  const [a, b] = await loop(page, [BLUE, PHOTO]);
  expect(await colorsAt(page, [MIDDLE], a)).toEqual([BLUE]);
  expect(await colorsAt(page, [MIDDLE], b)).toEqual([PHOTO]);
  for (const id of [a, b]) {
    expect(JSON.stringify(await photoOf(page, id))).toContain(
      'goes round in a circle',
    );
  }
  await undo(page, a);
  expect(await colorsAt(page, [MIDDLE], b)).toEqual([BLUE]);
  expect(JSON.stringify(await photoOf(page, b))).not.toContain(
    'goes round in a circle',
  );
});

// The loop closes while the other photo still calculates, or once it has.
for (const wait of [0, 30, 130, 600]) {
  test(`the photos of a loop closed ${wait} ms after an edit of the other say so before any file is made`, async ({
    page,
  }) => {
    await start(page);
    const a = await openImage(page, solidPhoto('a.png', 500, 500, BLUE));
    const b = await openImage(page, solidPhoto('b.png', 500, 500, PHOTO));
    const values = { fit: 'stretch', placement: HALF };
    await addLayer(page, 'layer:image', { ...values, photos: [b] }, null, a);
    await page.waitForTimeout(800);
    await undo(page, a);
    await addLayer(page, 'layer:image', { ...values, photos: [a] }, null, b);
    await page.waitForTimeout(wait);
    await undo(page, a, true);
    for (const id of [a, b]) {
      await expect
        .poll(async () => JSON.stringify(await photoOf(page, id)))
        .toContain('goes round in a circle');
    }
  });
}

test('a photo can’t be placed on one it shows, but each can be a page of the other’s PDF', async ({
  page,
}) => {
  await start(page);
  const a = await openImage(page, solidPhoto('a.png', 80, 80, BLUE));
  const b = await openImage(page, solidPhoto('b.png', 80, 80, PHOTO));
  await addLayer(page, 'layer:image', { photos: [b] }, null, a);
  const before = await photoOf(page, b, 'layers');
  expect(
    await refused(page, 'add_layer', {
      photoId: b,
      toolId: 'layer:image',
      values: { photos: [a] },
      layerId: null,
    }),
  ).toContain('a.png');
  expect(await photoOf(page, b, 'layers')).toEqual(before);
  await undo(page, a);
  for (const id of [a, b]) await addLayer(page, 'layer:pdf', null, null, id);
  for (const photoId of [a, b]) {
    const { mimeType, bytes } = await exported(page, { photoId });
    expect(mimeType).toBe('application/pdf');
    expect(bytes.toString('latin1').match(/\/MediaBox/g)).toHaveLength(2);
  }
});
