import type { Page } from '@playwright/test';
import { addLayer, call, paste, setValues } from '../engine/agent';
import { savedProject } from '../engine/models/kept';
import { callTool, expect, test, ui } from '../fixtures';
import { thingsPhoto } from '../things';
import { take, undoOn } from './area-draw';
import {
  apart,
  type Box,
  doWork,
  idle,
  keepPicture,
  openAgain,
  openKept,
  selectionAgain,
  stepsNow,
  toolsNow,
} from './area-work';
import { openThings, THINGS_SIZE } from './find';
import { edgeThere, selectArea } from './selection';

/*
 * What is done with a selection comes out the same however it is done and
 * wherever it is kept (docs/build/items/S-23.md): by an agent as by a hand,
 * on a layer of any kind, on artboards, in the work and the project opened
 * again.
 */

const ALL = ['cutout', 'sky', 'depth', 'objects', 'people', 'erase'];
const [W, H] = THINGS_SIZE;
const BALL: Box = [370, 210, 510, 350];
const rectOf = ([left, top, right, bottom]: Box) => ({
  kind: 'rect',
  xy: [left / W, top / H, (right - left) / W, (bottom - top) / H],
});
const undo = (page: Page) => page.keyboard.press('ControlOrMeta+z');
const masked = async (page: Page, stepId: string) =>
  (await stepsNow(page)).find((step) => step.stepId === stepId)?.values?.mask;

test('an agent’s erase, background and adjust are the hand’s, pixel for pixel; proposed, the photo waits', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await openThings(page, { items: ALL });
  // An ellipse beside a photo's own value, for both to go under or over.
  await addLayer(page, 'layer:adjust', { exposure: 0.2 });
  await selectArea(page, {
    kind: 'ellipse',
    xy: [BALL[0] / W, BALL[1] / H, 140 / W, 140 / H],
  });
  await edgeThere(page);
  await selectionAgain(page);
  await idle(page);
  const before = (await toolsNow(page)).length;
  const agent = (action: string, more = {}) => ({
    photoId: null,
    action,
    ...more,
  });
  for (const id of ['erase', 'background', 'adjust'] as const) {
    await selectionAgain(page);
    await doWork(page, id);
    await expect
      .poll(async () => (await toolsNow(page)).length, id)
      .toBe(before + 1);
    const value = async () => {
      if (id !== 'adjust') return;
      const made = (await stepsNow(page)).filter(
        ({ toolId, values }) =>
          toolId === 'layer:adjust' && values?.mask !== undefined,
      );
      await setValues(page, made.at(-1)?.stepId as string, { exposure: -1 });
    };
    await value();
    await idle(page);
    await keepPicture(page, 'hand');
    const order = await toolsNow(page);
    while ((await toolsNow(page)).length > before) await undo(page);
    await idle(page);

    const { layerRows, stage } = ui(page);
    const rows = await layerRows.count();
    const undone = await undoOn(page).getAttribute('aria-label');
    const proposed = await callTool(page, 'selection', agent(id), 'propose');
    expect(proposed.data, id).toMatchObject({ proposed: true });
    await expect(stage).toBeVisible();
    await expect(layerRows, id).toHaveCount(rows);
    expect(await undoOn(page).getAttribute('aria-label')).toBe(undone);

    await call(page, 'selection', agent(id));
    expect(await toolsNow(page), id).toEqual(order);
    await value();
    await idle(page);
    await keepPicture(page, 'agent');
    expect((await apart(page, 'hand', 'agent')).count, id).toBe(0);
    while ((await toolsNow(page)).length > before) await undo(page);
    await idle(page);
  }
});

test('hidden of a text, a tilted shape and a star: that alone, and all of it there with the mask off', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await openThings(page, { items: ALL });
  const hole: Box = [380, 120, 440, 260];
  await keepPicture(page, 'bare');
  const placement = { x: 0.55, y: 0.2, width: 0.35, height: 0.5, rotation: 0 };
  for (const [name, toolId, values] of [
    ['a text', 'layer:text', { text: 'HHHH', color: '#ff00ff' }],
    [
      'a tilted shape',
      'layer:shape',
      {
        shape: 'rect',
        fill: '#00c000',
        placement: { ...placement, rotation: 24 },
      },
    ],
    ['a star', 'layer:shape', { shape: 'star', fill: '#00c0c0' }],
  ] as const) {
    const { stepId, layerId } = (await addLayer(page, toolId, {
      ...(toolId === 'layer:text' ? { position: 'free' } : {}),
      placement,
      ...values,
    })) as { stepId: string; layerId: string };
    await call(page, 'select', { photoId: null, id: stepId, same: null });
    await idle(page);
    await keepPicture(page, 'whole');
    await selectArea(page, rectOf(hole));
    await edgeThere(page);
    await selectionAgain(page);
    await page.keyboard.press('Delete');
    await expect.poll(() => masked(page, stepId), name).toBe('area');
    await idle(page);
    await keepPicture(page, 'hidden');
    const gone = await apart(page, 'whole', 'hidden', hole);
    expect(gone.outside, name).toBe(0);
    expect(gone.count, name).toBeGreaterThan(500);

    // Moved, what is hidden of it is the same part: the photo shows there.
    await call(page, 'transform', {
      photoId: null,
      ids: [stepId],
      to: null,
      by: [-120 / W, 0],
      scale: null,
      rotate: null,
      each: null,
    });
    await idle(page);
    await keepPicture(page, 'moved');
    const there: Box = [hole[0] - 118, hole[1] + 2, hole[2] - 122, hole[3] - 2];
    const shown = await apart(page, 'bare', 'moved', there);
    expect((shown.count ?? 0) - (shown.outside ?? 0), name).toBe(0);
    expect(shown.count, name).toBeGreaterThan(500);
    await undo(page);
    await idle(page);
    await keepPicture(page, 'again');
    expect((await apart(page, 'hidden', 'again')).count, name).toBe(0);

    await setValues(page, stepId, null, { 'layer.mask': 'none' });
    await idle(page);
    await keepPicture(page, 'back');
    expect((await apart(page, 'whole', 'back')).count, name).toBe(0);
    await call(page, 'remove', { photoId: null, id: layerId });
  }
});

test.describe('kept', () => {
  test.use({ diskProfile: true });

  test('a 4200 px picture laid small and hidden in part is all there in the work and the project opened again', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await openKept(page);
    await paste(page, [thingsPhoto('logo.png', 7)]);
    await expect.poll(async () => (await toolsNow(page)).length).toBe(1);
    await idle(page);
    await keepPicture(page, 'whole');
    const [laid] = await stepsNow(page);
    const { asset } = laid.values ?? {};
    const box = laid.values?.placement as {
      x: number;
      y: number;
      width: number;
      height: number;
    };
    const hole: Box = [
      Math.round((box.x + box.width * 0.6) * W),
      Math.round((box.y + box.height * 0.5) * H),
      Math.round((box.x + box.width * 0.9) * W),
      Math.round((box.y + box.height * 0.9) * H),
    ];
    await selectArea(page, rectOf(hole));
    await edgeThere(page);
    await selectionAgain(page);
    await page.keyboard.press('Delete');
    await expect.poll(() => masked(page, laid.stepId as string)).toBe('area');
    await idle(page);
    await keepPicture(page, 'hidden');
    const gone = await apart(page, 'whole', 'hidden', hole);
    expect(gone.outside).toBe(0);
    expect(gone.count).toBeGreaterThan(1000);

    const project = await savedProject(page);
    const kept = async () => {
      await idle(page);
      await keepPicture(page, 'reopened');
      expect((await apart(page, 'hidden', 'reopened')).count).toBe(0);
      const [again] = await stepsNow(page);
      expect(again.values?.asset).toEqual(asset);
      await setValues(page, again.stepId as string, null, {
        'layer.mask': 'none',
      });
      await idle(page);
      await keepPicture(page, 'back');
      expect((await apart(page, 'whole', 'back')).count).toBe(0);
    };
    // The pictures to compare with go with the page.
    const pictures = await page.evaluate(() => {
      const { __pictures } = window as unknown as {
        __pictures: Record<string, ImageData>;
      };
      return Object.entries(__pictures).map(
        ([name, { data, width, height }]) => {
          let text = '';
          for (let i = 0; i < data.length; i += 8192) {
            text += String.fromCharCode(...data.subarray(i, i + 8192));
          }
          return { name, width, height, base64: btoa(text) };
        },
      );
    });
    const putBack = () =>
      page.evaluate((pictures) => {
        const host = window as unknown as {
          __pictures: Record<string, ImageData>;
        };
        host.__pictures = Object.fromEntries(
          pictures.map(({ name, width, height, base64 }) => [
            name,
            new ImageData(
              Uint8ClampedArray.from(atob(base64), (c) => c.charCodeAt(0)),
              width,
              height,
            ),
          ]),
        );
      }, pictures);
    await openAgain(page);
    await putBack();
    await kept();
    await call(page, 'close_photo', { photoId: null });
    await paste(page, [project]);
    await expect(ui(page).stage).toBeVisible({ timeout: 20_000 });
    await kept();
  });
});

test('on artboards, what is erased off a layer and filled stays on its page', async ({
  page,
}) => {
  await openThings(page, { items: ALL });
  await call(page, 'new_canvas', {
    width: 300,
    height: 400,
    background: '#ffffff',
    name: 'pages',
    pages: 2,
    gap: null,
  });
  await expect(ui(page).stage).toBeVisible();
  const { stepId } = (await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#00c000',
    placement: { x: 0.05, y: 0.1, width: 0.9, height: 0.4, rotation: 0 },
  })) as { stepId: string };
  await call(page, 'select', { photoId: null, id: stepId, same: null });
  await idle(page);
  await take(page, 'm');
  await selectArea(page, { kind: 'rect', xy: [0.1, 0.2, 0.2, 0.1] });
  await edgeThere(page);
  await page.keyboard.press('Delete');
  await expect.poll(() => masked(page, stepId)).toBe('area');
  await doWork(page, 'fill');
  await page.locator('[data-fill-way="color"]').click();
  await page.getByRole('button', { name: 'Apply' }).click();
  await expect.poll(async () => (await toolsNow(page)).length).toBe(2);
  await idle(page);
  const { failed } = (await call(page, 'get_photo', {
    photoId: null,
    detail: null,
  })) as { failed?: unknown };
  expect(failed ?? []).toEqual([]);
});
