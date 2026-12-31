import type { Page } from '@playwright/test';
import { rgb, share } from '../design/paint-bucket';
import { penOn, spot, undo } from '../design/pen';
import { addLayer, call, colorsAt, start } from '../engine/agent';
import { expect, settle, stubPaper, test, ui } from '../fixtures';
import { undos } from '../masks/mask';
import { retouched } from '../retouch/retouch';

/*
 * What a shape is filled with that repeats: picked by its picture, made of
 * what is selected, and changed while it repeats
 * (docs/build/items/S-56.md).
 */

const [RED, BLUE, BARE] = ['#e02020', '#2040e0', '#8899aa'];

/** A shape at a box of the photo's pixels (1200 × 800). */
const shape = (
  page: Page,
  [x, y, w, h]: [number, number, number, number],
  values: Record<string, unknown> = {},
) =>
  addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: RED,
    strokeWidth: 0,
    placement: {
      x: x / 1200,
      y: y / 800,
      width: w / 1200,
      height: h / 800,
      rotation: 0,
    },
    ...values,
  });

async function select(page: Page, id: unknown) {
  await call(page, 'select', { photoId: null, id: String(id), same: null });
  await settle(page);
}

const valuesOf = async (page: Page, id: unknown) =>
  (await retouched(page)).find((each) => each.id === String(id))?.values ?? {};

const pick = (page: Page, id: string) =>
  ui(page).column.locator(`[data-pattern="${id}"]`);
const bar = (page: Page) => page.locator('[data-pattern-bar]');
const ground = (page: Page) => page.locator('[data-pattern-ground] canvas');

/** Colors of what shows while a pattern is changed, at places of the photo's pixels. */
const groundAt = (page: Page, at: readonly [number, number][]) =>
  ground(page).evaluate((canvas: HTMLCanvasElement, places) => {
    const context = canvas.getContext('2d');
    return places.map(([x, y]) => [
      ...(context
        ?.getImageData(
          Math.floor((x * canvas.width) / 1200),
          Math.floor((y * canvas.height) / 800),
          1,
          1,
        )
        .data.slice(0, 3) ?? []),
    ]);
  }, at);

test('a pattern is picked by its picture, in the shape’s color, and a color is said beside it', async ({
  page,
}) => {
  await start(page);
  await penOn(page, null);
  const { stepId } = await shape(page, [200, 200, 400, 400]);
  await select(page, stepId);
  await ui(page).column.locator('[data-kind="pattern"]').click();
  await expect(pick(page, 'dots')).toHaveAttribute('aria-pressed', 'true');
  await pick(page, 'checker').click();
  // 5 % of 800: 40 px a repeat, the color top right of each.
  await expect
    .poll(() =>
      colorsAt(
        page,
        share([
          [210, 210],
          [230, 210],
          [250, 210],
        ]),
      ),
    )
    .toEqual([BARE, RED, BARE].map(rgb));
  await expect(
    ui(page).column.getByRole('button', { name: 'Fill color' }),
  ).toBeVisible();
});

test('what is selected is made a pattern, opened where it repeats, and changed there: every fill of it changes', async ({
  page,
}) => {
  await stubPaper(page);
  await start(page);
  await penOn(page, null);
  // Filled later: its pattern is beside it.
  const { stepId: big } = await shape(page, [600, 100, 500, 600]);
  const { stepId } = await shape(page, [200, 300, 60, 40]);
  await select(page, stepId);
  const before = await undos(page);
  await ui(page).column.locator('[data-feature="make-pattern"]').click();
  await expect(bar(page)).toContainText('Editing Pattern 1');
  expect(await undos(page)).toBe(before + 1);
  // Nothing but it, over all of the photo, with no line between two of it.
  const across = Array.from({ length: 200 }, (_, i): [number, number] => [
    3 + 5.9 * i,
    2 + 3.9 * i,
  ]);
  await expect
    .poll(async () => new Set((await groundAt(page, across)).map(String)).size)
    .toBe(1);
  expect((await groundAt(page, [[700, 400]]))[0]).toEqual(rgb(RED));

  // Its artwork pressed is what is selected, and another color shows at once.
  const [x, y] = await spot(page, [230, 320]);
  await page.mouse.click(x, y);
  const art = ui(page).column.locator('[data-fill="solid"]');
  await expect(art).toBeVisible();
  await expect(bar(page)).toBeVisible();
  const swatch = (await retouched(page)).filter(
    ({ kind, values }) => kind === 'shape' && values.fill === RED,
  );
  expect(swatch).toHaveLength(3);
  await art.getByRole('button', { name: 'Cream' }).click();
  await expect
    .poll(async () => (await groundAt(page, [[900, 600]]))[0])
    .toEqual(rgb('#fff7ee'));

  await bar(page).getByRole('button', { name: 'Done' }).click();
  await expect(bar(page)).toBeHidden();
  await expect(ground(page)).toHaveCount(0);
  // Put on the other one, as large as it was drawn.
  await select(page, big);
  await ui(page).column.locator('[data-kind="pattern"]').click();
  await pick(page, 'dots').waitFor();
  await ui(page)
    .column.getByRole('toolbar', { name: 'Pattern' })
    .getByRole('button', { name: 'Pattern 1' })
    .click();
  await expect
    .poll(async () => (await valuesOf(page, big)).fillPatternSize)
    .toBe(7.5);
  await expect
    .poll(() => colorsAt(page, share([[800, 400]])))
    .toEqual([rgb('#fff7ee')]);

  // From the fill to its pattern and back: the shape is selected again.
  await ui(page).column.locator('[data-edit-pattern]').click();
  await expect(bar(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(bar(page)).toBeHidden();
  await expect(pick(page, 'dots')).toBeVisible();
});

test('a shape drawn while a pattern is changed is part of it, and an undo past Done goes on with it', async ({
  page,
}) => {
  await stubPaper(page);
  await start(page);
  await penOn(page, null);
  const { stepId } = await shape(page, [200, 300, 100, 100], {
    shape: 'ellipse',
  });
  await select(page, stepId);
  await ui(page).column.locator('[data-feature="make-pattern"]').click();
  await expect(ground(page)).toBeVisible();
  const { stepId: small } = await shape(page, [300, 400, 20, 20], {
    fill: BLUE,
  });
  // It is one with it: the repeat is 120 px now, and it is in every one.
  await expect
    .poll(() =>
      groundAt(page, [
        [310, 410],
        [430, 410],
        [310, 530],
        [310, 350],
      ]),
    )
    .toEqual([BLUE, BLUE, BLUE, '#ffffff'].map(rgb));
  const layers = await retouched(page);
  expect(layers.some(({ id }) => id === String(small))).toBe(true);
  // Taken back by one undo.
  await undo(page);
  await expect(bar(page)).toBeVisible();
  await expect
    .poll(async () => (await groundAt(page, [[350, 350]]))[0])
    .toEqual(rgb(RED));

  await bar(page).getByRole('button', { name: 'Done' }).click();
  await expect(bar(page)).toBeHidden();
  await undo(page);
  await expect(bar(page)).toBeVisible();
  // To before it was made: the photo as it was.
  await undo(page);
  await expect(bar(page)).toBeHidden();
  await expect(ground(page)).toHaveCount(0);
});

test('a layer that is no part of it selected ends it', async ({ page }) => {
  await stubPaper(page);
  await start(page);
  await penOn(page, null);
  const { stepId: other } = await shape(page, [800, 100, 100, 100]);
  const { stepId } = await shape(page, [200, 300, 60, 60]);
  await select(page, stepId);
  await ui(page).column.locator('[data-feature="make-pattern"]').click();
  await expect(ground(page)).toBeVisible();
  // It doesn't show here, and a press on where it is selects nothing of it.
  const [x, y] = await spot(page, [850, 150]);
  await page.mouse.click(x, y);
  await expect(bar(page)).toBeVisible();
  await select(page, other);
  await expect(bar(page)).toBeHidden();
  await expect
    .poll(() =>
      colorsAt(
        page,
        share([
          [230, 330],
          [500, 500],
        ]),
      ),
    )
    .toEqual([RED, BARE].map(rgb));
});
