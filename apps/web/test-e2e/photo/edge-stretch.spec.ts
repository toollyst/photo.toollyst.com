import { undo } from '../engine/agent';
import { expect, expectNoCutText, test, ui } from '../fixtures';
import { fitted, openStretched, pressFit, projectionOf } from './edge-stretch';
import {
  GRID,
  GROUPS,
  groupPhoto,
  measured,
  uprightsStray,
} from './group-photo';
import { lensOf } from './straighten';

/*
 * Faces a wide lens stretched near the edges taken back by one value, the
 * wall behind them as straight (docs/build/items/N-13.md).
 */

test('a press fits it to the faces: the ends of the row are round again, the wall stands and no edge is empty', async ({
  page,
}) => {
  const group = await openStretched(page, groupPhoto());
  const before = await measured(page, 5);
  expect(before.stretch[0]).toBeGreaterThan(1.25);
  expect(before.stretch[4]).toBeGreaterThan(1.25);

  await pressFit(page);
  const amount = await projectionOf(page);
  expect(amount).toBeGreaterThan(40);
  await expect(fitted(group)).toHaveText('The edges are fitted to the faces.');
  const after = await measured(page, 5);
  for (const stretch of after.stretch) expect(stretch).toBeLessThan(1.1);
  expect(await uprightsStray(page)).toBeLessThan(0.004);
  // Filled to its corners.
  const { across, down } = GRID;
  const last = across * down - 1;
  for (const at of [0, across - 1, last - across + 1, last]) {
    expect(Math.max(...after.colors[at])).toBeGreaterThan(50);
  }

  // One undo, and it is as it was.
  await undo(page);
  expect(await lensOf(page)).toBeUndefined();
  const { stretch } = await measured(page, 5);
  expect(stretch[0]).toBeCloseTo(before.stretch[0], 3);
});

test('by hand: the value is dragged by its keys, and set back; what it keeps shows with it', async ({
  page,
}) => {
  const group = await openStretched(page, groupPhoto());
  const slider = group.getByRole('slider', { name: 'Edge stretch' });
  const keeps = group.getByRole('button', { name: 'Round faces' });
  await expect(keeps).toHaveCount(0);
  await slider.focus();
  for (let i = 0; i < 5; i++) await page.keyboard.press('Shift+ArrowRight');
  await expect.poll(() => projectionOf(page)).toBe(50);
  await expect(keeps).toBeVisible();
  await expectNoCutText(page, 'the group');

  await keeps.click();
  await expect
    .poll(async () => (await lensOf(page))?.values.projectionKeeps)
    .toBe('faces');
  await pressFit(page);
  const { stretch } = await measured(page, 5);
  for (const each of stretch) expect(each).toBeLessThan(1.035);
  expect((await lensOf(page))?.values.projectionKeeps).toBe('faces');

  await group.getByRole('button', { name: 'Reset edge stretch' }).click();
  await expect.poll(() => projectionOf(page)).toBe(0);
});

test('it says why nothing is done, and what is left', async ({ page }) => {
  const group = await openStretched(page, groupPhoto({ heads: GROUPS.alone }));
  await pressFit(page);
  await expect(fitted(group)).toContainText('No face is stretched');
  expect(await lensOf(page)).toBeUndefined();
});

test('a face in a corner is told of', async ({ page }) => {
  const group = await openStretched(page, groupPhoto({ heads: GROUPS.corner }));
  await pressFit(page);
  await expect(fitted(group)).toContainText('Round faces');
  // Moved by hand since, it is said no more.
  await ui(page).column.getByRole('slider', { name: 'Edge stretch' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(fitted(group)).toBeEmpty();
});

test('without a lens in the file it is taken for 24 mm, and said; with no face it is left to the hand', async ({
  page,
}) => {
  const { file, faces } = groupPhoto({ says: false });
  const group = await openStretched(page, { file, faces });
  await pressFit(page);
  await expect(fitted(group)).toContainText('24 mm');
  expect(await projectionOf(page)).toBeGreaterThan(20);
});

test('no face at all is said', async ({ page }) => {
  const { file } = groupPhoto();
  const group = await openStretched(page, { file, faces: [] });
  await pressFit(page);
  await expect(fitted(group)).toContainText('No face was found');
});
