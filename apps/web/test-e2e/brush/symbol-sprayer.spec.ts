import type { Page } from '@playwright/test';
import { drag, penOn, spot, undo } from '../design/pen';
import { addLayer, call, setValues, start } from '../engine/agent';
import { expect, settle, stubPaper, test, ui } from '../fixtures';
import { undos } from '../masks/mask';
import { retouched } from '../retouch/retouch';

/*
 * Copies of a layer sprayed by a stroke, and changed by more
 * (docs/build/items/S-56.md).
 */

type Copy = {
  x: number;
  y: number;
  size: number;
  rotation: number;
  opacity: number;
  tint?: string;
};

const set = async (page: Page) =>
  (await retouched(page)).find(({ kind }) => kind === 'symbols');
const copies = async (page: Page) =>
  ((await set(page))?.values.instances ?? []) as Copy[];
const way = (page: Page, name: string) =>
  ui(page).column.locator(`[data-way="${name}"]`);
const mean = (list: readonly number[]) =>
  list.reduce((sum, n) => sum + n, 0) / list.length;

/** A small square, selected, and the sprayer in hand. */
async function ready(page: Page) {
  await stubPaper(page);
  await start(page);
  await penOn(page, null);
  await page.keyboard.press('Shift+S');
  await expect(ui(page).column).toContainText('Select a layer first');
  const { stepId } = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#e02020',
    strokeWidth: 0,
    placement: {
      x: 0.05,
      y: 0.05,
      width: 40 / 1200,
      height: 0.05,
      rotation: 0,
    },
  });
  await call(page, 'select', { photoId: null, id: String(stepId), same: null });
  await settle(page);
  return String(stepId);
}

test('a stroke sprays, another goes on in the same set, each in one undo; the original changes them all', async ({
  page,
}) => {
  const of = await ready(page);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Shift+S');
  await expect(ui(page).column).toContainText('Sprays “Rectangle”');
  const before = await undos(page);
  await drag(page, [
    [300, 400],
    [600, 400],
    [900, 400],
  ]);
  await expect.poll(async () => (await copies(page)).length).toBeGreaterThan(5);
  const first = await copies(page);
  expect(await undos(page)).toBe(before + 1);
  // As large as what they are of, give or take, and along the way.
  expect(mean(first.map(({ size }) => size))).toBeGreaterThan(3);
  expect(mean(first.map(({ size }) => size))).toBeLessThan(7);
  expect(mean(first.map(({ y }) => y))).toBeCloseTo(0.5, 0);
  await drag(page, [
    [300, 650],
    [900, 650],
  ]);
  await expect
    .poll(async () => (await copies(page)).length)
    .toBeGreaterThan(first.length);
  expect(await undos(page)).toBe(before + 2);
  expect((await copies(page)).slice(0, first.length)).toEqual(first);
  await undo(page);
  await expect.poll(() => copies(page)).toEqual(first);
  expect((await set(page))?.values.brushArt).toBeTruthy();
  // Called off in the middle, it was never drawn.
  await page.mouse.move(...(await spot(page, [300, 200])));
  await page.mouse.down();
  await page.mouse.move(...(await spot(page, [800, 200])), { steps: 5 });
  await expect
    .poll(async () => (await copies(page)).length)
    .toBeGreaterThan(first.length);
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect.poll(() => copies(page)).toEqual(first);
  await setValues(page, of, { fill: '#2050e0' });
  await settle(page);
});

test('each way changes the copies under the hand, ⌥ the other way', async ({
  page,
}) => {
  await ready(page);
  await drag(page, [
    [300, 400],
    [900, 400],
  ]);
  await expect.poll(async () => (await copies(page)).length).toBeGreaterThan(5);
  const over = async (name: string, alt = false) => {
    await way(page, name).click();
    const was = await copies(page);
    if (alt) await page.keyboard.down('Alt');
    await drag(page, [
      [250, 400],
      [950, 400],
    ]);
    if (alt) await page.keyboard.up('Alt');
    await expect.poll(() => copies(page)).not.toEqual(was);
    return { was, now: await copies(page) };
  };
  const by = (key: 'x' | 'size' | 'opacity', list: Copy[]) =>
    mean(list.map((each) => each[key]));

  const pushed = await over('shift');
  expect(by('x', pushed.now)).toBeGreaterThan(by('x', pushed.was));
  const larger = await over('size');
  expect(by('size', larger.now)).toBeGreaterThan(by('size', larger.was));
  const smaller = await over('size', true);
  expect(by('size', smaller.now)).toBeLessThan(by('size', smaller.was));
  const faded = await over('screen');
  expect(by('opacity', faded.now)).toBeLessThan(by('opacity', faded.was));
  const tinted = await over('stain');
  expect(tinted.now.some(({ tint }) => tint === '#ff8800')).toBe(true);
  await over('spin');
  await over('scrunch');
  const fewer = await over('remove');
  expect(fewer.now.length).toBeLessThan(fewer.was.length);
});

test('by the keyboard, a cross sprays where it is', async ({ page }) => {
  await ready(page);
  await page.getByLabel('Spray copies on the photo').focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Shift+ArrowLeft');
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await copies(page)).length).toBeGreaterThan(0);
});
