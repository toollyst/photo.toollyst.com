import type { Page } from '@playwright/test';
import { addLayer, call, colorsAt, exported } from '../engine/agent';
import { expect, test, ui } from '../fixtures';
import { title } from '../selection/area-draw';
import { openThings } from '../selection/find';
import {
  useSelection as changeSelection,
  edgeThere,
  maskOf,
  type Point,
  selectArea,
} from '../selection/selection';
import {
  at100,
  HAIR,
  hairy,
  lookAs,
  refineIt,
  selectDisc,
  setEdge,
  shot,
  viewThere,
} from './refined';

/*
 * Where a refined selection goes (docs/build/items/S-22.md): a layer's
 * mask, a new layer, or only the old color taken from its edge; and how
 * what was cut out before is cleaned.
 */

const undo = (page: Page) => page.keyboard.press('ControlOrMeta+z');
const send = (page: Page, to: 'mask' | 'layer' | 'clean') =>
  ui(page).column.locator(`[data-send="${to}"]`);
const said = (page: Page, words: string) =>
  expect(page.getByText(words, { exact: false }).first()).toBeVisible();

type Layers = { steps?: { id: string; toolId?: string; values?: object }[] };
const layers = async (page: Page) =>
  JSON.stringify(
    (
      (await call(page, 'get_photo', {
        photoId: null,
        detail: 'layers',
      })) as Layers & { layers: unknown }
    ).layers,
  );

/** The hair selected as its picture has it, by the radius. */
async function hairSelected(page: Page) {
  await hairy(page);
  await selectDisc(page, 20);
  await changeSelection(page, {
    action: 'refine',
    refine: { radius: (100 * 50) / HAIR[1] },
  });
  await edgeThere(page);
}

/** White on a layer of its own, right under the top one. */
async function onWhite(page: Page) {
  await call(page, 'select', { photoId: null, id: 'source', same: null });
  const { layerId } = (await addLayer(page, 'layer:fill', {
    color: '#ffffff',
  })) as { layerId: string };
  await call(page, 'move', { photoId: null, id: layerId, direction: 'down' });
}

/**
 * The photo's file against what is selected on white: how far what is
 * partly selected is from the hair's own color, and how far all of it is
 * from the photo cut by the selection's mask.
 */
async function cutOut(page: Page) {
  const { base64, mimeType } = await exported(page);
  return page.evaluate(
    async ({ base64, mimeType }) => {
      const mask = await (
        window as unknown as {
          __photoE2E: { selectionMask(): Promise<{ data: Uint8Array }> };
        }
      ).__photoE2E.selectionMask();
      const bitmap = await createImageBitmap(
        new Blob([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))], {
          type: mimeType,
        }),
      );
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      const context = canvas.getContext('2d');
      if (!context) throw new Error('no canvas');
      context.drawImage(bitmap, 0, 0);
      const { data } = context.getImageData(0, 0, bitmap.width, bitmap.height);
      const HAIR = [90, 51, 32];
      let [off, count, wrong] = [0, 0, 0];
      for (let p = 0; p < mask.data.length; p++) {
        const share = mask.data[p] / 255;
        if (!share && Math.min(...data.subarray(p * 4, p * 4 + 3)) < 253) {
          wrong++;
        }
        // Less than this a level of the file is a tenth of its color.
        if (share < 0.1 || share === 1) continue;
        count++;
        for (let c = 0; c < 3; c++) {
          const own = (data[p * 4 + c] - 255 * (1 - share)) / share;
          off += Math.abs(own - HAIR[c]) / 3;
        }
      }
      return { off: off / count, count, wrong };
    },
    { base64, mimeType },
  );
}

test('as a new layer it is the photo cut by the selection, its old color gone as much as asked; one undo, said, selected, the tool down', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await hairSelected(page);
  const mask = await maskOf(page);
  const before = await layers(page);
  await refineIt(page);
  const offs: number[] = [];
  for (const fringe of [0, 100]) {
    await setEdge(page, 'Color fringe', fringe);
    // The mask's shape is the same.
    expect((await maskOf(page))?.digest).toBe(mask?.digest);
    await send(page, 'layer').click();
    await said(page, 'Made a layer of what is selected');
    await expect(title(page)).toContainText('Pixels');
    await expect(ui(page).column.locator('[data-look="white"]')).toHaveCount(0);
    expect((await maskOf(page))?.digest).toBe(mask?.digest);
    await onWhite(page);
    const { off, count, wrong } = await cutOut(page);
    expect(count).toBeGreaterThan(2000);
    expect(wrong).toBe(0);
    offs.push(off);
    // The white, its place, and the layer: one undo each.
    for (let i = 0; i < 3; i++)
      await call(page, 'undo', { photoId: null, redo: false });
    expect(await layers(page)).toBe(before);
    await page.keyboard.press('m');
    await refineIt(page);
  }
  expect(offs[1]).toBeLessThan(offs[0] / 2);
});

test('on white with the color gone it looks as the layer will on white, to two levels at 100%', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await hairSelected(page);
  await refineIt(page);
  await at100(page);
  await expect(
    ui(page).column.getByRole('button', { name: 'It shows on white' }),
  ).toBeVisible();
  const plain = async () => {
    await page.mouse.move(2, 2);
    await page.waitForTimeout(300);
    return shot(page);
  };
  await lookAs(page, 'white');
  const at0 = await plain();
  await setEdge(page, 'Color fringe', 100);
  await viewThere(page, 'white');
  const view = await plain();
  await send(page, 'layer').click();
  await said(page, 'Made a layer of what is selected');
  await onWhite(page);
  await changeSelection(page, { action: 'deselect' });
  await call(page, 'select', { photoId: null, id: 'source', same: null });
  await expect(
    page.locator('[data-stage][aria-busy="true"]:not([inert] *)'),
  ).toHaveCount(0);
  const layer = await plain();
  const off = await page.evaluate(
    async ([a, b, c]) => {
      const pixels = async (png: string) => {
        const bitmap = await createImageBitmap(
          await (await fetch(`data:image/png;base64,${png}`)).blob(),
        );
        const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
        const context = canvas.getContext('2d');
        context?.drawImage(bitmap, 0, 0);
        return context?.getImageData(0, 0, bitmap.width, bitmap.height)
          .data as Uint8ClampedArray;
      };
      const [seen, made, was] = [
        await pixels(a),
        await pixels(b),
        await pixels(c),
      ];
      let [most, over, changed] = [0, 0, 0];
      // As wide, but one is cut above what was still said in the corner.
      const all = Math.min(seen.length, made.length, was.length);
      for (let i = 0; i < all; i++) {
        const by = Math.abs(seen[i] - made[i]);
        if (by > 2) over++;
        most = Math.max(most, by);
        changed = Math.max(changed, Math.abs(seen[i] - was[i]));
      }
      return { most, over, changed };
    },
    [view.png, layer.png, at0.png],
  );
  expect(off.changed).toBeGreaterThan(12);
  expect(off).toMatchObject({ over: 0 });
});

test('as the mask of the layer selected; in place of one it had, it says so; with none selected it says why not', async ({
  page,
}) => {
  await hairSelected(page);
  const mask = await maskOf(page);
  await refineIt(page);
  await expect(send(page, 'mask')).toBeDisabled();
  await said(page, 'Select a layer to make this its mask.');
  const { stepId } = (await addLayer(page, 'layer:fill', {
    color: '#ff0000',
  })) as { stepId: string };
  await call(page, 'select', { photoId: null, id: stepId, same: null });
  await setEdge(page, 'Color fringe', 40);
  await send(page, 'mask').click();
  await said(page, 'What is selected is the layer’s mask now');
  await expect(page.getByText('It took the place of')).toHaveCount(0);
  const values = async () =>
    JSON.stringify(
      await call(page, 'get_photo', { photoId: null, detail: stepId }),
    );
  expect(await values()).toContain('"maskDecontaminate":40');
  // Selected still, and what is selected is as it was.
  expect((await maskOf(page))?.digest).toBe(mask?.digest);

  // Its fringe is a value of the layer now.
  await changeSelection(page, { action: 'deselect' });
  await ui(page).column.locator('[data-feature="decontaminate"]').click();
  await setEdge(page, 'Color fringe', 70);
  expect(await values()).toContain('"maskDecontaminate":70');
  await undo(page);
  expect(await values()).toContain('"maskDecontaminate":40');
  await undo(page);

  await page.keyboard.press('m');
  await refineIt(page);
  await setEdge(page, 'Move edge', 10);
  await send(page, 'mask').click();
  await said(page, 'It took the place of the mask it had.');
});

test('only the color: over the photo, nothing off the edge changed, all of it when none was asked', async ({
  page,
}) => {
  await hairSelected(page);
  const plain = await exported(page);
  await refineIt(page);
  await send(page, 'clean').click();
  await said(page, 'Color fringe was 0, so all of it went: 100%');
  const clean = await exported(page);
  const changed = await page.evaluate(
    async ([a, b]) => {
      const mask = await (
        window as unknown as {
          __photoE2E: { selectionMask(): Promise<{ data: Uint8Array }> };
        }
      ).__photoE2E.selectionMask();
      const pixels = async (base64: string) => {
        const bitmap = await createImageBitmap(
          new Blob([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))]),
        );
        const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
        const context = canvas.getContext('2d');
        context?.drawImage(bitmap, 0, 0);
        return context?.getImageData(0, 0, bitmap.width, bitmap.height)
          .data as Uint8ClampedArray;
      };
      const [was, is] = [await pixels(a), await pixels(b)];
      let [on, off] = [0, 0];
      for (let p = 0; p < mask.data.length; p++) {
        const by = Math.max(
          ...[0, 1, 2].map((c) => Math.abs(was[p * 4 + c] - is[p * 4 + c])),
        );
        if (!mask.data[p] || mask.data[p] === 255) off = Math.max(off, by);
        else on = Math.max(on, by);
      }
      return { on, off };
    },
    [plain.base64, clean.base64],
  );
  expect(changed.on).toBeGreaterThan(30);
  expect(changed.off).toBe(0);
  await undo(page);
  expect((await exported(page)).base64).toBe(plain.base64);
});

test('nothing is left to send when its values leave nothing; matting is for what has a clear edge of its own', async ({
  page,
}) => {
  await hairSelected(page);
  await refineIt(page);
  await setEdge(page, 'Move edge', -400);
  for (const to of ['mask', 'layer', 'clean'] as const) {
    await expect(send(page, to)).toBeDisabled();
  }
  await setEdge(page, 'Move edge', 0);
  await expect(send(page, 'layer')).toBeEnabled();
  const features = ui(page).column.locator('[data-feature]');
  const offered = () =>
    features.evaluateAll((all) =>
      all.map((each) => (each as HTMLElement).dataset.feature),
    );
  await send(page, 'layer').click();
  await said(page, 'Made a layer of what is selected');
  await changeSelection(page, { action: 'deselect' });
  // Cut by its layer's mask alone: there is no clear pixel on it.
  await expect.poll(offered).toContain('decontaminate');
  expect(await offered()).not.toContain('layer:matting');
  await undo(page);
  await undo(page);

  // Pixels cut to the selection have one.
  const { stepId } = (await changeSelection(page, {
    action: 'copy',
  })) as { stepId: string };
  await call(page, 'select', { photoId: null, id: stepId, same: null });
  await changeSelection(page, { action: 'deselect' });
  await expect.poll(offered).toContain('layer:matting');
  expect(await offered()).not.toContain('decontaminate');
  await onWhite(page);
  await call(page, 'select', { photoId: null, id: stepId, same: null });
  const before = await exported(page);
  await ui(page).column.locator('[data-feature="layer:matting"]').click();
  await expect(title(page)).toContainText('Matting');
  expect((await exported(page)).base64).not.toBe(before.base64);
  await call(page, 'undo', { photoId: null, redo: false });
  expect((await exported(page)).base64).toBe(before.base64);
});

test('people as a new layer have none of the background with them, and nothing of theirs is let through', async ({
  page,
}) => {
  // Two people, found as sure as the model gets: 91.7%, never all of it.
  await openThings(page, { items: ['people'] });
  const valuesOf = async (
    person: number | null,
    parts: string[] | null,
    at: Point[],
  ) => {
    await selectArea(page, { kind: 'people', people: { person, parts } });
    await edgeThere(page);
    return (await maskOf(page, at))?.values;
  };
  // Off them: between the two, in the corners, on the red things by them.
  const away: Point[] = [
    [300, 200],
    [4, 4],
    [596, 396],
    [70, 100],
    [530, 100],
  ];
  const none = away.map(() => 0);
  // A person's shirt, and across its edge, where it fades out.
  const inside: Point[] = [[180, 300]];
  const edge = Array.from({ length: 9 }, (_, i): Point => [80 + i, 300]);
  const everyone = await valuesOf(null, null, [...inside, ...away, ...edge]);
  expect(everyone?.slice(0, 6)).toEqual([255, ...none]);
  // One of them alone, to its very end.
  expect(await valuesOf(1, null, edge)).toEqual(everyone?.slice(6));
  // Their hair, all of it; a face and its neck, with no seam between.
  const hair: Point = [180, 64];
  expect(await valuesOf(null, ['hair'], [hair, ...away])).toEqual([
    255,
    ...none,
  ]);
  const chin = Array.from({ length: 16 }, (_, i): Point => [180, 164 + i]);
  expect(
    Math.min(...((await valuesOf(1, ['face-skin', 'body-skin'], chin)) ?? [0])),
  ).toBeGreaterThan(250);

  await valuesOf(null, null, []);
  await refineIt(page);
  await send(page, 'layer').click();
  await said(page, 'Made a layer of what is selected');
  await onWhite(page);
  const shown = await colorsAt(
    page,
    [...away, ...inside].map(([x, y]) => [x / 600, y / 400]),
  );
  for (const color of shown.slice(0, away.length)) {
    expect(Math.min(...color.slice(0, 3))).toBeGreaterThan(252);
  }
  // The red of who is in it, as in the photo.
  expect(shown[away.length][1]).toBeLessThan(45);
});
