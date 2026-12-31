import type { Page } from '@playwright/test';
import { addLayer, colorsAt } from '../engine/agent';
import { expect, test } from '../fixtures';
import { openAgain, openKept } from '../selection/area-work';
import { THINGS_SIZE } from '../selection/find';
import { edgeThere, selectArea, useSelection } from '../selection/selection';
import {
  addPart,
  brushShare,
  brushSize,
  keepHeldMask,
  keepMask,
  maskInHand,
  masksApart,
  partNames,
  parts,
  rested,
  rowMask,
  rub,
  undos,
  way,
} from './mask';
import { edgeValue, refineIt, setEdge } from './refined';

/*
 * The edge of a layer's mask refined (docs/build/items/S-24.md): as that of
 * a selection is, kept with the photo, and changed again later.
 */

test.use({ diskProfile: true });
test.setTimeout(60_000);

const SIZE = THINGS_SIZE;

const cover = (page: Page) => page.locator('[data-cover-color]');

/** Opens the refining of the mask in hand. */
async function refineMask(page: Page) {
  await maskInHand(page).locator('[data-mask-refine]').click();
  await expect(edgeValue(page, 'Radius')).toBeVisible();
}

test('refined as a selection is; opened again its radius alone is changed, and what was painted after it stays', async ({
  page,
}) => {
  const models = await openKept(page);
  await selectArea(page, { kind: 'subject' });
  await edgeThere(page);
  await refineIt(page);
  await setEdge(page, 'Radius', 6);
  await setEdge(page, 'Soften edge', 3);
  await page.keyboard.press('Escape');
  await edgeThere(page);
  await keepMask(page, 'selection');
  await useSelection(page, { action: 'deselect' });

  await addLayer(page, 'layer:adjust', { exposure: -60 });
  await rested(page);
  await page.keyboard.press('q');
  await expect(maskInHand(page)).toBeVisible();
  await addPart(page, 'subject');
  await expect(parts(page)).toHaveCount(1);
  await rested(page);
  await refineMask(page);
  await setEdge(page, 'Radius', 6);
  await setEdge(page, 'Soften edge', 3);
  // Put down, the mask tool is back, the edge a line of its list.
  await page.keyboard.press('Escape');
  await expect(maskInHand(page)).toBeVisible();
  await expect.poll(() => partNames(page)).toEqual(['Subject', 'Refined edge']);
  await page.waitForTimeout(600);
  await rested(page);
  await keepHeldMask(page, 'mask');
  const { most, sum } = await masksApart(page, 'selection', 'mask');
  expect(sum).toBeGreaterThan(20_000);
  expect(most).toBeLessThanOrEqual(1);

  // Painted after, far from the edge.
  await way(page, 'show').click();
  await brushSize(page, 40);
  await brushShare(page, 'Softness', 0);
  await rub(page, SIZE, [
    [330, 60],
    [370, 60],
  ]);
  await rested(page);
  await expect(parts(page)).toHaveCount(3);
  // The cover's color is the device's, there again as it is opened.
  await page.keyboard.press('Shift+O');
  await expect(cover(page)).toHaveAttribute('data-cover-color', 'magenta');
  await page.keyboard.press('Escape');
  const runs = { ...models.runs };
  const lit = () => colorsAt(page, [[350 / 600, 60 / 400]]);
  const painted = await lit();
  await openAgain(page);
  expect(await lit()).toEqual(painted);
  await rowMask(page, /^Mask of/).click();
  await expect(parts(page)).toHaveCount(3);
  await expect(cover(page)).toHaveAttribute('data-cover-color', 'magenta');
  await keepHeldMask(page, 'before');
  await parts(page)
    .filter({ hasText: 'Refined edge' })
    .locator('[aria-pressed]')
    .first()
    .click();
  await page.getByRole('button', { name: 'Refine this edge again' }).click();
  await expect(edgeValue(page, 'Radius')).toHaveValue('6');
  const edits = await undos(page);
  await setEdge(page, 'Radius', 14);
  await page.waitForTimeout(700);
  await rested(page);
  expect(await undos(page)).toBe(edits + 1);
  await page.keyboard.press('Escape');
  await keepHeldMask(page, 'after');
  expect((await masksApart(page, 'before', 'after')).most).toBeGreaterThan(10);
  expect(await lit()).toEqual(painted);
  expect(models.runs).toEqual(runs);
  // The line taken out: as before it was refined, what was painted still there.
  const line = parts(page).filter({ hasText: 'Refined edge' });
  await line.getByRole('button', { name: 'Take Refined edge out' }).click();
  await expect(parts(page)).toHaveCount(2);
  await rested(page);
  expect(await lit()).toEqual(painted);
  expect(models.runs).toEqual(runs);
});
