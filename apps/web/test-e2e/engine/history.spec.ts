import type { Page } from '@playwright/test';
import { initializeCanvas, writePsdUint8Array } from 'ag-psd';

import { expect, stubAgPsd, type TestFile, test, ui } from '../fixtures';
import {
  addLayer,
  call,
  colorsAt,
  newCanvas,
  setValues,
  start,
  undo,
} from './agent';
import { idle, reopened } from './kept';
import { keptText, openFromDisk } from './on-disk';

/*
 * A photo's history and the photo as it was (S-18): straight to any edit
 * and back to what was left, the pixels only that held too; what a layered
 * file came with is the photo as it was opened, whenever it is opened; and
 * what is painted back lies where it was on the photo, however it was cut
 * since.
 */

initializeCanvas(
  () => {
    throw new Error('No canvas here');
  },
  (width, height) =>
    ({
      width,
      height,
      data: new Uint8ClampedArray(width * height * 4),
    }) as ImageData,
);

const solid = (width: number, height: number, rgba: number[]) => ({
  width,
  height,
  data: new Uint8ClampedArray(
    Array.from({ length: width * height }, () => rgba).flat(),
  ),
});

/** Blue all over, a red square in its upper left corner. */
const layered = (name = 'layered.psd'): TestFile => ({
  name,
  mimeType: 'image/vnd.adobe.photoshop',
  buffer: Buffer.from(
    writePsdUint8Array({
      width: 200,
      height: 100,
      children: [
        {
          name: 'Back',
          left: 0,
          top: 0,
          right: 200,
          bottom: 100,
          imageData: solid(200, 100, [0, 0, 255, 255]),
        },
        {
          name: 'Red',
          left: 0,
          top: 0,
          right: 50,
          bottom: 50,
          imageData: solid(50, 50, [255, 0, 0, 255]),
        },
      ],
    }),
  ),
});

const RED = [255, 0, 0];
const BLUE = [0, 0, 255];
const WHITE = [255, 255, 255];
const GREEN = [0, 255, 0];

type Entry = {
  entryId: string;
  did: string;
  left?: { leftId: string; edits: number }[];
};

const history = async (page: Page, photoId: string) =>
  (await call(page, 'history', { photoId, action: 'list' }, 'ask')) as {
    count: number;
    done: number;
    entries: Entry[];
  };

const paintAll = (
  page: Page,
  photoId: string,
  snapshotId: string | null = null,
) =>
  call(page, 'snapshots', {
    photoId,
    action: 'paint',
    snapshotId,
    name: null,
    strokes: [{ points: [0, 0.5, 1, 0.5], size: 300, soft: 0 }],
  });

const filled = (x: number, y: number, color: string) => ({
  fill: color,
  strokeWidth: 0,
  placement: { x, y, width: 0.2, height: 0.2, rotation: 0 },
});

test('goes straight to an edit, and brings back what was left there with the pixels only it held', async ({
  page,
}) => {
  await start(page);
  const id = await newCanvas(page, 200, 100);
  const { stepId } = await addLayer(
    page,
    'layer:shape',
    filled(0.1, 0.1, '#ff0000'),
  );
  // Its pixels are made here, and only what is left will hold them.
  await call(page, 'layer', {
    photoId: id,
    id: stepId,
    action: 'rasterize',
    name: null,
    with: null,
  });
  await addLayer(page, 'layer:shape', filled(0.6, 0.6, '#00ff00'));
  expect(
    await colorsAt(page, [
      [0.2, 0.2],
      [0.7, 0.7],
    ]),
  ).toEqual([RED, GREEN]);
  await call(page, 'history', { photoId: id, action: 'go', entryId: null });
  expect(await colorsAt(page, [[0.2, 0.2]])).toEqual([WHITE]);
  await addLayer(page, 'layer:fill', { color: '#0000ff' });
  await undo(page, id);
  await addLayer(page, 'layer:fill', { color: '#ff0000' });
  const { count, entries, left } = (await call(page, 'history', {
    photoId: id,
    action: 'list',
  })) as { count: number; entries: Entry[]; left: Entry['left'] };
  expect([count, entries.length]).toEqual([1, 1]);
  expect(left?.map(({ edits }) => edits)).toEqual([1, 3]);
  await call(page, 'history', {
    photoId: id,
    action: 'bring_back',
    leftId: left?.[1].leftId,
  });
  expect(
    await colorsAt(page, [
      [0.2, 0.2],
      [0.7, 0.7],
      [0.5, 0.1],
    ]),
  ).toEqual([RED, GREEN, WHITE]);
  await undo(page, id);
  await undo(page, id, true);
  expect(await colorsAt(page, [[0.7, 0.7]])).toEqual([GREEN]);
});

test('paints back a shape of a snapshot where it was on the photo, cropped and enlarged since', async ({
  page,
}) => {
  await start(page);
  const id = await newCanvas(page, 200, 100);
  // On the photo from (120, 60) to (160, 80).
  const { layerId } = await addLayer(
    page,
    'layer:shape',
    filled(0.6, 0.6, '#ff0000'),
  );
  const { snapshotId } = await call(page, 'snapshots', {
    photoId: id,
    action: 'take',
    snapshotId: null,
    name: 'With the square',
  });
  await call(page, 'remove', { photoId: id, id: layerId });
  // Its lower right quarter, twice as large.
  await addLayer(page, 'layer:crop', {
    area: { x: 0.5, y: 0.5, width: 0.5, height: 0.5 },
    aspect: 'free',
  });
  await addLayer(page, 'layer:resize', { mode: 'scale', scale: 200 });
  await paintAll(page, id, String(snapshotId));
  // (120, 60)–(160, 80) is (40, 20)–(120, 60) of the 200 × 100 there now.
  const inside = [
    [42, 22],
    [118, 58],
  ];
  const outside = [
    [37, 22],
    [42, 17],
    [123, 58],
    [118, 63],
  ];
  const at = ([x, y]: number[]): [number, number] => [x / 200, y / 100];
  expect(await colorsAt(page, inside.map(at))).toEqual(inside.map(() => RED));
  expect(await colorsAt(page, outside.map(at))).toEqual(
    outside.map(() => WHITE),
  );
});

test.describe('a layered file', () => {
  test.use({ diskProfile: true });

  test('opens with nothing to undo, and is as it came whenever it is opened', async ({
    page,
  }) => {
    await stubAgPsd(page);
    await start(page);
    const id = await openFromDisk(page, layered());
    await idle(page);
    expect(await history(page, id)).toMatchObject({ count: 0, done: 0 });
    const nothing = await undo(page, id);
    expect(nothing.changed).toBe(false);
    expect(
      await colorsAt(page, [
        [0.1, 0.2],
        [0.6, 0.6],
      ]),
    ).toEqual([RED, BLUE]);
    const { snapshots } = await call(page, 'snapshots', {
      photoId: id,
      action: 'list',
      snapshotId: null,
      name: null,
    });
    // What it came with is no snapshot anyone took.
    expect(snapshots).toEqual([]);

    // All of it covered and its red square gone; then as it came, painted back.
    const { layers } = (await call(page, 'get_photo', {
      photoId: id,
      detail: null,
    })) as { layers: { name: string; groupId?: string; stepId?: string }[] };
    const red = layers.find(({ name }) => name === 'Red');
    await call(page, 'remove', {
      photoId: id,
      id: red?.groupId ?? red?.stepId,
    });
    const cover = await addLayer(page, 'layer:fill', { color: '#00ff00' });
    const seen = () =>
      colorsAt(page, [
        [0.1, 0.2],
        [0.6, 0.6],
      ]);
    expect(await seen()).toEqual([GREEN, GREEN]);
    await paintAll(page, id);
    expect(await seen()).toEqual([RED, BLUE]);
    await undo(page, id);
    await setValues(page, String(cover.stepId), { color: '#ffffff' });
    await expect(ui(page).stage).toBeVisible();
    await idle(page);

    // Its work opened again: the file's layers still, not those it was left with.
    await expect
      .poll(() => keptText(page, id, 'document.json'))
      .toContain('#ffffff');
    await reopened(page);
    expect(await seen()).toEqual([WHITE, WHITE]);
    await paintAll(page, id);
    expect(await seen()).toEqual([RED, BLUE]);
    // And so is another photo made of the same file.
    await undo(page, id);
    const copy = await call(page, 'virtual_copy', { id });
    await paintAll(page, String(copy.photoId));
    expect(await colorsAt(page, [[0.1, 0.2]])).toEqual([RED]);
  });
});
