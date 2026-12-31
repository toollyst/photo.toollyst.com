import type { Page } from '@playwright/test';
import { addLayer, call, photoOf } from '../engine/agent';
import { expect, test, ui } from '../fixtures';
import { blank, type XY } from '../selection/area-draw';
import { openThings, THINGS_SIZE } from '../selection/find';
import { selectArea } from '../selection/selection';
import {
  addPart,
  agentOnMask,
  brushSize,
  maskInHand,
  partNames,
  parts,
  rested,
  rowMask,
  rub,
  shownAt,
  takeMask,
  undos,
} from './mask';

/*
 * A layer's mask made by an agent and by a hand (docs/build/items/S-24.md):
 * the same document, and either goes on from what the other made.
 */

const ALL = ['cutout', 'sky', 'depth', 'objects', 'people', 'erase'];
const SIZE: XY = THINGS_SIZE;

/** What a step is kept as, its ids and those of its pixels each by when it is first met: two photos made the same way have the same. */
async function keptAs(page: Page, stepId: string) {
  const { name: _, ...all } = await photoOf(page, null, stepId);
  const ids = new Map<string, string>();
  return JSON.parse(
    JSON.stringify(all).replace(
      /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g,
      (id) => {
        if (!ids.has(id)) ids.set(id, `#${ids.size}`);
        return ids.get(id) as string;
      },
    ),
  );
}

const added = async (page: Page, tool: string, values = {}) =>
  (await addLayer(page, tool, values)) as { stepId: string; layerId?: string };

test('parts put in, switched off and refined, a correction for one layer only: an agent’s are kept as a hand’s are', async ({
  page,
}) => {
  await openThings(page, { items: ALL });
  await added(page, 'layer:shape', { shape: 'rect', fill: '#ffcc00' });
  const byHand = await added(page, 'layer:adjust', { exposure: -60 });
  await rested(page);
  await takeMask(page);
  // One pressed while another is found waits for its turn.
  await addPart(page, 'sky');
  await addPart(page, 'subject', 'subtract');
  await expect(parts(page)).toHaveCount(2);
  await addPart(page, 'linear', 'intersect');
  await expect(parts(page)).toHaveCount(3);
  await rested(page);
  await parts(page).nth(1).getByRole('button', { name: /off$/ }).click();
  await page.keyboard.press('Escape');
  await rested(page);
  const hand = await keptAs(page, byHand.stepId);
  await ui(page)
    .column.locator('[data-only-below]')
    .getByRole('switch')
    .click();
  await rested(page);
  const handOnly = await photoOf(page, null, null);

  await call(page, 'remove', { photoId: null, id: byHand.stepId });
  const { stepId } = await added(page, 'layer:adjust', { exposure: -60 });
  await selectArea(page, { kind: 'sky', how: 'add', mask: stepId });
  await selectArea(page, { kind: 'subject', how: 'subtract', mask: stepId });
  // Where the tool lays a new one.
  await selectArea(page, {
    kind: 'linear',
    how: 'intersect',
    xy: [0.5, 0.35, 0.5, 0.65],
    mask: stepId,
  });
  await agentOnMask(page, stepId, 'off', { part: 2 });
  await rested(page);
  expect(await keptAs(page, stepId)).toEqual(hand);
  await call(page, 'clip', {
    photoId: null,
    ids: [stepId],
    by: 'below',
    hide: null,
    brightness: null,
  });
  const shapeOf = (photo: Record<string, unknown>) =>
    JSON.stringify(photo.layers).replace(/"[^"]*Id":"[^"]+",?/g, '');
  expect(shapeOf(await photoOf(page, null, null))).toBe(shapeOf(handOnly));
});

test('a hand goes on painting a mask an agent made, and an agent reads what the hand did', async ({
  page,
}) => {
  await blankThings(page);
  const { stepId } = await added(page, 'layer:fill', { color: '#ffffff' });
  await selectArea(page, {
    kind: 'rect',
    how: 'replace',
    xy: [0, 0, 0.5, 1],
    mask: stepId,
  });
  await call(page, 'select', { photoId: null, id: stepId, same: null });
  await rested(page);
  await rowMask(page, /^Mask of/).click();
  await expect(maskInHand(page)).toBeVisible();
  expect(await partNames(page)).toEqual(['Rectangle']);
  await brushSize(page, 60);
  await page.locator('[data-mask-way="show"]').click();
  const edits = await undos(page);
  await rub(page, SIZE, [
    [440, 200],
    [460, 200],
  ]);
  await rested(page);
  expect(await undos(page)).toBe(edits + 1);
  expect(
    await shownAt(page, [
      [0.25, 0.5],
      [450 / 600, 0.5],
      [0.75, 0.9],
    ]),
  ).toEqual([255, 255, 0]);
  await parts(page).first().getByRole('button', { name: /off$/ }).click();
  await rested(page);
  const { layers } = (await photoOf(page)) as {
    layers: { contains?: { stepId?: string; mask?: unknown }[] }[];
  };
  const all = layers.flatMap(({ contains, ...own }) => [
    own as { stepId?: string; mask?: unknown },
    ...(contains ?? []),
  ]);
  expect(all.find((each) => each.stepId === stepId)?.mask).toEqual({
    parts: ['rect (off)', 'brush over those before: 1 stroke'],
  });
});

const blankThings = async (page: Page) => {
  await openThings(page, { items: ALL });
  await blank(page, ...SIZE, '#000000');
};
