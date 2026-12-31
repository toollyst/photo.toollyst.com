import type { Page } from '@playwright/test';
import { call } from '../engine/agent';
import { expect, notBusy, test, ui } from '../fixtures';
import { undos } from '../masks/mask';
import { onScreen, type XY } from '../selection/area-draw';
import { MOLES, openFace, PIMPLES, SIZE } from './blemished';
import { retouched, setLine, shownAt } from './retouch';

/*
 * The blemish tool (docs/build/items/A-08.md): taken, it heals the pimples
 * of the faces found and leaves the moles; a ring pressed turns one over,
 * and all of it is one undo.
 */

async function take(page: Page) {
  await page.keyboard.press('j');
  await ui(page).column.locator('[data-group-tool="blemishes"]').click();
}
const strokes = async (page: Page) =>
  (await retouched(page))
    .filter(({ kind }) => kind === 'heal')
    .map(({ values }) => (values.strokes as unknown[]).length);
const press = async (page: Page, at: XY) => {
  const [x, y] = await onScreen(page, SIZE, at);
  await page.mouse.click(x, y);
};
const rings = (page: Page, kind: 'sore' | 'own', on: boolean) =>
  page.locator(`[data-blemish="${kind}"][aria-pressed="${on}"]`);

test('pimples are healed as the tool is taken and moles stay; a ring turns one over, all one undo', async ({
  page,
}) => {
  await openFace(page);
  const before = await undos(page);
  const was = await shownAt(page, SIZE, [...PIMPLES, ...MOLES]);
  await take(page);
  await expect(rings(page, 'sore', true)).toHaveCount(3);
  await expect(rings(page, 'own', false)).toHaveCount(2);
  await expect.poll(() => strokes(page)).toEqual([3]);
  await expect(page.locator('[data-blemishes-healed]')).toHaveText(
    '3 healed, 2 left',
  );
  await notBusy(page);
  const now = await shownAt(page, SIZE, [...PIMPLES, ...MOLES]);
  for (const i of [0, 1]) {
    // As light as the skin round it.
    expect(now[i][1], `${was[i]} → ${now[i]}`).toBeGreaterThan(150);
    expect(was[i][1]).toBeLessThan(130);
  }
  // The moles are there: only the rings beside them came.
  for (const i of [3, 4]) {
    expect(Math.abs(now[i][1] - was[i][1]), `${now[i]}`).toBeLessThan(12);
  }

  await rings(page, 'own', false).first().click();
  await expect.poll(() => strokes(page)).toEqual([4]);
  await rings(page, 'sore', true).first().click();
  await expect.poll(() => strokes(page)).toEqual([3]);
  // Where nothing was found a hand heals too.
  await press(page, [450, 330]);
  await expect.poll(() => strokes(page)).toEqual([4]);
  await page.locator('[data-blemishes-own]').click();
  await expect.poll(() => strokes(page)).toEqual([5]);
  expect(await undos(page)).toBe(before + 1);
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(() => strokes(page)).toEqual([]);
  await expect(rings(page, 'sore', false)).toHaveCount(3);
});

test('the sensitivity heals fainter ones and lets go of them; taken again it goes on where it was', async ({
  page,
}) => {
  await openFace(page);
  await take(page);
  await expect.poll(() => strokes(page)).toEqual([3]);
  await setLine(page, 'Sensitivity', 0);
  await expect.poll(async () => (await strokes(page))[0] ?? 0).toBeLessThan(3);
  await setLine(page, 'Sensitivity', 65);
  await expect.poll(() => strokes(page)).toEqual([3]);
  await page.keyboard.press('v');
  await ui(page)
    .layers.getByRole('button', { name: /^Blemishes/ })
    .first()
    .click();
  await ui(page).column.locator('[data-blemishes-again]').click();
  await expect(rings(page, 'sore', true)).toHaveCount(3);
  expect(await strokes(page)).toEqual([3]);
  await ui(page).column.locator('[data-blemishes-off]').click();
  await expect.poll(() => strokes(page)).toEqual([]);
});

test('an agent heals and is told of the moles', async ({ page }) => {
  await openFace(page);
  const made = await call(page, 'heal_blemishes', { photoId: null });
  expect(made).toMatchObject({ healed: 3 });
  expect(made.left).toHaveLength(2);
});

test('no face: nothing is changed', async ({ page }) => {
  await openFace(page, { faces: [] });
  await take(page);
  await expect(page.getByText('No face was found').first()).toBeVisible();
  expect(await strokes(page)).toEqual([]);
});
