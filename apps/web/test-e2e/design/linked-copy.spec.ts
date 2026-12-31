import { addLayer, call, colorsAt, setValues, start } from '../engine/agent';
import { expect, settle, stubPaper, test, ui } from '../fixtures';
import { undos } from '../masks/mask';
import { retouched } from '../retouch/retouch';
import { rgb, share } from './paint-bucket';
import { drag, penOn, undo } from './pen';

/*
 * A layer's linked copies (docs/build/items/S-56.md): made by a press,
 * taken by the box round what shows, in colors of their own, following the
 * original.
 */

const [RED, BLUE, GREEN, BARE] = ['#e02020', '#2050e0', '#20a040', '#8899aa'];

/** A red box 200–400 by 200–400 px, outlined, selected. */
async function original(page: Parameters<typeof start>[0]) {
  await stubPaper(page);
  await start(page);
  await penOn(page, null);
  const { stepId } = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: RED,
    stroke: '#111111',
    strokeWidth: 1,
    placement: {
      x: 200 / 1200,
      y: 200 / 800,
      width: 200 / 1200,
      height: 200 / 800,
      rotation: 0,
    },
  });
  await call(page, 'select', { photoId: null, id: String(stepId), same: null });
  await settle(page);
  return String(stepId);
}

const copy = async (page: Parameters<typeof start>[0]) =>
  (await retouched(page)).find(({ kind }) => kind === 'instance');

test('a press makes one, taken by the box round what shows; the original changed, it changes', async ({
  page,
}) => {
  const of = await original(page);
  const before = await undos(page);
  await ui(page)
    .column.getByRole('button', { name: /^Linked copy/ })
    .click();
  await expect.poll(async () => (await copy(page))?.kind).toBe('instance');
  expect(await undos(page)).toBe(before + 1);
  // From where it lies, a little off the original, to the right: 32 px off, dragged 600.
  await page.keyboard.press('v');
  await drag(page, [
    [332, 332],
    [932, 332],
  ]);
  await expect
    .poll(() =>
      colorsAt(
        page,
        share([
          [300, 300],
          [932, 332],
          [834, 332],
          [830, 332],
          [500, 332],
        ]),
      ),
    )
    .toEqual([RED, RED, '#111111', '#111111', BARE].map(rgb));
  await setValues(page, of, { fill: BLUE });
  await expect
    .poll(() => colorsAt(page, share([[932, 332]])))
    .toEqual([rgb(BLUE)]);
  // Grown, so is the copy, about its own middle; moved, the copy stays.
  await setValues(page, of, {
    placement: { x: 0.5, y: 0.6, width: 0.25, height: 0.25, rotation: 0 },
  });
  await expect
    .poll(() =>
      colorsAt(
        page,
        share([
          [932, 332],
          [932 - 140, 332],
          [932 + 140, 332],
          [932 + 160, 332],
        ]),
      ),
    )
    .toEqual([BLUE, BLUE, BLUE, BARE].map(rgb));
});

test('its own colors, and back; its corners kept; its original a press away', async ({
  page,
}) => {
  await original(page);
  await ui(page)
    .column.getByRole('button', { name: /^Linked copy/ })
    .click();
  await expect.poll(async () => (await copy(page))?.kind).toBe('instance');
  const { column } = ui(page);
  const colors = column.getByRole('list', { name: 'Colors of this copy' });
  await colors.locator('[data-color]').first().click();
  const hex = page.locator('[data-color-picker]').getByLabel('HEX');
  await hex.fill(GREEN);
  await hex.press('Enter');
  await page.keyboard.press('Escape');
  // The copy lies over the original: its corner past it.
  const at = share([
    [420, 420],
    [210, 210],
  ]);
  await expect.poll(() => colorsAt(page, at)).toEqual([GREEN, RED].map(rgb));
  await colors
    .getByRole('button', { name: /^Follow the original again/ })
    .click();
  await expect.poll(() => colorsAt(page, at)).toEqual([RED, RED].map(rgb));

  await column.locator('[data-nine-slice]').click();
  await expect
    .poll(async () => (await copy(page))?.values.nineSlice)
    .toBe(true);
  await undo(page);
  await column.locator(`[data-original]`).click();
  await expect(column.locator('[data-original]')).toHaveCount(0);
  await expect(column.locator('[data-outline]')).toBeVisible();
});
