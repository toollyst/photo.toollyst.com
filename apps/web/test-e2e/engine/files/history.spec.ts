import type { Page } from '@playwright/test';

import { callTool, expect, stubAgPsd, test, ui } from '../../fixtures';
import {
  addLayer,
  call,
  colorsAt,
  decode,
  newCanvas,
  type Point,
  refused,
  setValues,
  start,
  undo,
} from '../agent';
import { layered } from '../layered';
import { startWithEveryModel } from '../models/every-model';
import { drawn, idle, reopened } from '../models/kept';
import { keptText, openFromDisk } from './on-disk';

/*
 * A photo's history and the photo as it was (S-18): straight to any edit
 * and back to what was left, the pixels only that held too; what a layered
 * file came with is the photo as it was opened, whenever it is opened; and
 * what is painted back lies where it was on the photo, however it was cut
 * since.
 */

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

/** The photo as it was before, as an agent looks at it: its size, and its colors at places. */
async function lookedAt(
  page: Page,
  photoId: string,
  before: string,
  points: Point[],
) {
  const result = await callTool(
    page,
    'render_photo',
    { photoId, longestSide: 4096, region: null, before },
    'ask',
  );
  expect(result.isError, result.text).toBeFalsy();
  const [image] = result.content as unknown as {
    data: string;
    mimeType: string;
  }[];
  const { width, height, pixels } = await decode(
    page,
    { base64: image.data, mimeType: image.mimeType },
    points,
  );
  return { size: [width, height], pixels: pixels.map((p) => p.slice(0, 3)) };
}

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

test('paints back all of what a stroke covers, and nothing beside it', async ({
  page,
}) => {
  await start(page);
  const id = await newCanvas(page, 200, 200);
  const { layerId } = await addLayer(page, 'layer:shape', {
    fill: '#ff0000',
    strokeWidth: 0,
    placement: { x: 0, y: 0, width: 1, height: 1, rotation: 0 },
  });
  const { snapshotId } = await call(page, 'snapshots', {
    photoId: id,
    action: 'take',
    snapshotId: null,
    name: 'Red',
  });
  await call(page, 'remove', { photoId: id, id: layerId });
  // Ten px on either side of the middle.
  await call(page, 'snapshots', {
    photoId: id,
    action: 'paint',
    snapshotId,
    name: null,
    strokes: [{ points: [0.2, 0.5, 0.8, 0.5], size: 10, soft: 0 }],
  });
  const across = (...at: number[]) => at.map((y): Point => [0.5, y / 200]);
  expect(await colorsAt(page, across(100, 92, 108))).toEqual([RED, RED, RED]);
  expect(await colorsAt(page, across(87, 113, 80))).toEqual([
    WHITE,
    WHITE,
    WHITE,
  ]);
});

test('is looked at as it was opened, at a snapshot and at an edit, cropped as it is now', async ({
  page,
}) => {
  await start(page);
  const id = await newCanvas(page, 200, 100);
  await addLayer(page, 'layer:shape', filled(0.6, 0.6, '#ff0000'));
  const { snapshotId } = await call(page, 'snapshots', {
    photoId: id,
    action: 'take',
    snapshotId: null,
    name: null,
  });
  await addLayer(page, 'layer:fill', { color: '#0000ff' });
  const { entries } = await history(page, id);
  await addLayer(page, 'layer:fill', { color: '#00ff00' });
  await addLayer(page, 'layer:crop', {
    area: { x: 0.5, y: 0.5, width: 0.5, height: 0.5 },
    aspect: 'free',
  });
  const count = (await history(page, id)).count;
  const at = (before: string) =>
    lookedAt(page, id, before, [
      [0.4, 0.4],
      [0.1, 0.1],
    ]);
  const near = async (before: string, colors: number[][]) => {
    const { size, pixels } = await at(before);
    expect(size).toEqual([100, 50]);
    // As a small WebP has them.
    for (const [i, color] of colors.entries()) {
      for (const [c, value] of color.entries()) {
        expect(Math.abs(pixels[i][c] - value)).toBeLessThanOrEqual(8);
      }
    }
  };
  await near('opened', [WHITE, WHITE]);
  await near(String(snapshotId), [RED, WHITE]);
  await near(entries[1].entryId, [BLUE, BLUE]);
  // Looked at, and no more.
  expect((await history(page, id)).count).toBe(count);
  expect(await colorsAt(page, [[0.4, 0.4]])).toEqual([GREEN]);
  expect(
    await refused(page, 'render_photo', {
      photoId: id,
      longestSide: null,
      region: null,
      before: 'gone',
    }),
  ).toContain('There is no gone to show');
});

test.describe('of what models drew', () => {
  test.use({ diskProfile: true });

  test('it is looked at with no model run, or it is said why not', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const every = await startWithEveryModel(page);
    let taken = '';
    const { photoId, runs } = await drawn(
      page,
      every,
      [900, 600],
      async (_, photoId) => {
        await addLayer(page, 'layer:denoise', { strength: 100 });
        await addLayer(page, 'layer:upscale', { factor: '2' });
        await idle(page);
        const { snapshotId } = await call(page, 'snapshots', {
          photoId,
          action: 'take',
          snapshotId: null,
          name: null,
        });
        taken = String(snapshotId);
        await addLayer(page, 'layer:adjust', { exposure: 40 });
      },
    );
    for (const before of ['opened', taken]) {
      const { size } = await lookedAt(page, photoId, before, []);
      expect(size, before).toEqual([1800, 1200]);
    }
    expect(every.runs).toEqual(runs);
  });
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
    const opened = await lookedAt(page, id, 'opened', [[0.1, 0.2]]);
    expect(opened.pixels[0][0]).toBeGreaterThan(240);
    expect(opened.pixels[0][1]).toBeLessThan(15);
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
