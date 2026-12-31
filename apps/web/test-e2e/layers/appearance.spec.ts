import type { Page } from '@playwright/test';
import { penOn, undo } from '../design/pen';
import { apart } from '../design/svg-apart';
import { addLayer, call, colorsAt, start } from '../engine/agent';
import { expect, settle, stubPaper, test, ui } from '../fixtures';
import { undos } from '../masks/mask';
import { retouched } from '../retouch/retouch';

/*
 * What more a shape is painted with, in the order it is listed, and the
 * effects its outline goes through (docs/build/items/S-54.md).
 */

const look = (page: Page) => ui(page).column.locator('[data-appearance]');
const effects = (page: Page) => ui(page).column.locator('[data-effects]');
const rows = (page: Page) =>
  look(page)
    .locator('[data-entry]')
    .evaluateAll((all) =>
      all.map((each) => each.getAttribute('data-entry') ?? ''),
    );
const grip = (page: Page, at: number) =>
  look(page).locator('[data-grip]').nth(at);
const valuesOf = async (page: Page, id: string) =>
  (await retouched(page)).find((each) => each.id === id)?.values as Record<
    string,
    unknown
  >;

/** A box 300–900 by 200–600 px, orange. */
async function withBox(page: Page, values: Record<string, unknown> = {}) {
  const { stepId } = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff8800',
    strokeWidth: 0,
    placement: { x: 0.25, y: 0.25, width: 0.5, height: 0.5, rotation: 0 },
    ...values,
  });
  const id = String(stepId);
  await call(page, 'select', { photoId: null, id, same: null });
  await settle(page);
  return id;
}
const middle = async (page: Page) => {
  await settle(page);
  return (await colorsAt(page, [[0.5, 0.5]]))[0];
};

const THREE = [
  { type: 'fill', color: '#ff0000' },
  { type: 'fill', color: '#00ff00' },
  { type: 'fill', color: '#0000ff', behind: true },
];

test.beforeEach(async ({ page }) => {
  await stubPaper(page);
  await start(page);
  await penOn(page, null);
});

test('rows are dragged and moved by key, and the photo is drawn in the order shown', async ({
  page,
}) => {
  await withBox(page, { appearance: THREE });
  expect(await rows(page)).toEqual(['fill', 'fill', 'own', 'fill']);
  expect(await middle(page)).toEqual([255, 0, 0]);

  // By key, the top one goes under the next, its grip still in hand.
  const before = await undos(page);
  await grip(page, 0).focus();
  await page.keyboard.press('ArrowDown');
  await expect(grip(page, 1)).toBeFocused();
  expect(await middle(page)).toEqual([0, 255, 0]);
  expect(await undos(page)).toBe(before + 1);

  // The shape's own is dragged over all, with nothing said over the rows.
  await expect(page.locator('[data-slot="toast"]')).toHaveCount(0, {
    timeout: 15_000,
  });
  await grip(page, 0).evaluate((each) =>
    each.scrollIntoView({ block: 'center' }),
  );
  const from = await grip(page, 2).boundingBox();
  const to = await grip(page, 0).boundingBox();
  if (!from || !to) throw new Error('no grips');
  await page.mouse.move(from.x + 8, from.y + 18);
  await page.mouse.down();
  await page.mouse.move(to.x + 8, to.y + 40, { steps: 5 });
  await page.mouse.move(to.x + 8, to.y + 14, { steps: 5 });
  // Escape puts it back where it was.
  await page.keyboard.press('Escape');
  await page.mouse.up();
  expect(await rows(page)).toEqual(['fill', 'fill', 'own', 'fill']);
  await page.mouse.move(from.x + 8, from.y + 18);
  await page.mouse.down();
  await page.mouse.move(to.x + 8, to.y + 14, { steps: 8 });
  await page.mouse.up();
  await expect.poll(() => rows(page)).toEqual(['own', 'fill', 'fill', 'fill']);
  expect(await middle(page)).toEqual([255, 136, 0]);
  expect((await apart(page)).differ).toBe(0);
  await undo(page);
  await expect.poll(() => rows(page)).toEqual(['fill', 'fill', 'own', 'fill']);
});

test('a line and a gradient are added, set, hidden, copied and taken away', async ({
  page,
}) => {
  const id = await withBox(page, { fill: '#223344' });
  await look(page).locator('[data-add-look="stroke"]').click();
  await expect.poll(() => rows(page)).toEqual(['own', 'stroke']);
  const width = look(page).getByRole('spinbutton', { name: 'Outline width' });
  await width.fill('40');
  await width.press('Enter');
  await settle(page);
  // Its half outside the edge is seen, under the shape's own fill.
  const [outside, inside] = await colorsAt(page, [
    [290 / 1200, 0.5],
    [310 / 1200, 0.5],
  ]);
  expect(outside).toEqual([255, 255, 255]);
  expect(inside).toEqual([0x22, 0x33, 0x44]);

  await look(page).locator('[data-add-look="fill"]').click();
  await look(page).getByRole('button', { name: 'Linear gradient' }).click();
  const bar = look(page).locator('[data-gradient]');
  await expect(bar).toBeVisible();
  await bar.getByRole('button', { name: 'Color 2 at 100%' }).click();
  await bar.locator('[data-color]').click();
  await page
    .locator('[data-color-picker]')
    .getByRole('textbox', { name: 'HEX' })
    .fill('#ff0000');
  await page.keyboard.press('Escape');
  const entries = async () =>
    (await valuesOf(page, id)).appearance as Record<string, unknown>[];
  await expect
    .poll(async () => (await entries())[0])
    .toEqual({
      type: 'fill',
      paint: 'linear',
      color: '#ffffff',
      end: '#ff0000',
      opacity: 50,
    });
  await look(page)
    .getByRole('combobox', { name: 'Blend mode' })
    .selectOption('Multiply');
  await expect.poll(async () => (await entries())[0].blend).toBe('multiply');
  await look(page).getByRole('button', { name: 'Hide Fill' }).click();
  await expect.poll(async () => (await entries())[0].hidden).toBe(true);
  await look(page).getByRole('button', { name: 'Duplicate' }).last().click();
  await expect
    .poll(() => rows(page))
    .toEqual(['fill', 'fill', 'own', 'stroke']);
  await look(page).getByRole('button', { name: 'Remove', exact: true }).click();
  await expect.poll(() => rows(page)).toEqual(['fill', 'own', 'stroke']);
});

test('an outline goes through its effects in order, each set by hand', async ({
  page,
}) => {
  const id = await withBox(page);
  const add = async (name: string) => {
    await effects(page).getByRole('button', { name: 'Add effect' }).click();
    await page.getByRole('menuitem', { name }).click();
  };
  await add('Offset path');
  const distance = effects(page).getByRole('spinbutton', { name: 'Distance' });
  await distance.fill('40');
  await distance.press('Enter');
  await settle(page);
  expect((await colorsAt(page, [[270 / 1200, 0.5]]))[0]).toEqual([255, 136, 0]);
  await add('Transform');
  const width = effects(page).getByRole('spinbutton', { name: 'Width' });
  await width.fill('50');
  await width.press('Enter');
  const kinds = async () =>
    ((await valuesOf(page, id)).effects as { type: string }[]).map(
      ({ type }) => type,
    );
  await expect.poll(kinds).toEqual(['offset', 'transform']);
  await settle(page);
  // 680 px, and then half as wide.
  const seen = await colorsAt(page, [
    [440 / 1200, 0.5],
    [420 / 1200, 0.5],
  ]);
  expect(seen[0]).toEqual([255, 136, 0]);
  expect(seen[1]).not.toEqual([255, 136, 0]);
  expect((await apart(page)).differ).toBeLessThan(50);
  await effects(page).locator('[data-grip]').nth(1).focus();
  await page.keyboard.press('ArrowUp');
  await expect.poll(kinds).toEqual(['transform', 'offset']);

  // One of its fills alone, too.
  await look(page).locator('[data-add-look="fill"]').click();
  await look(page).getByRole('button', { name: 'Add effect' }).click();
  await page.getByRole('menuitem', { name: 'Roughen' }).click();
  const tried = async () =>
    (
      (await valuesOf(page, id)).appearance as {
        effects?: { type: string; seed: number }[];
      }[]
    )[0].effects;
  await expect
    .poll(tried)
    .toEqual([expect.objectContaining({ type: 'roughen', seed: 0 })]);
  await look(page).getByRole('button', { name: 'Another try' }).click();
  await expect.poll(async () => (await tried())?.[0].seed).toBeGreaterThan(0);
});
