import type { Page } from '@playwright/test';
import { penOn, spot, undo } from '../design/pen';
import { addLayer, call, colorsAt, start } from '../engine/agent';
import { expect, settle, stubPaper, test, ui } from '../fixtures';
import { undos } from '../masks/mask';
import { retouched } from '../retouch/retouch';

/*
 * One color picker wherever a color is (docs/build/items/S-54.md): a field
 * and a strip, numbers, the photo's own, one off the photo, and swatches
 * which what they are put on follows.
 */

const column = (page: Page) => ui(page).column;
const picker = (page: Page) => page.locator('[data-color-picker]');
const outline = (page: Page) =>
  column(page).locator('[data-outline] [data-color]');

async function withBox(page: Page, values: Record<string, unknown> = {}) {
  const { stepId } = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#00aa00',
    stroke: '#cc3300',
    strokeWidth: 5,
    placement: { x: 0.25, y: 0.25, width: 0.5, height: 0.5, rotation: 0 },
    ...values,
  });
  const id = String(stepId);
  await call(page, 'select', { photoId: null, id, same: null });
  await settle(page);
  return id;
}

const valuesOf = async (page: Page, id: string) =>
  (await retouched(page)).find((each) => each.id === id)?.values as Record<
    string,
    unknown
  >;

test.beforeEach(async ({ page }) => {
  await stubPaper(page);
  await start(page);
  await penOn(page, null);
});

test('a color is dragged, typed and undone as one', async ({ page }) => {
  const id = await withBox(page);
  await outline(page).click();
  const before = await undos(page);
  const field = picker(page).getByRole('slider', {
    name: 'Saturation and brightness',
  });
  const box = await field.boundingBox();
  if (!box) throw new Error('no field');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  // Past its corner: all of the hue there is.
  await page.mouse.move(box.x + box.width + 40, box.y - 40, { steps: 6 });
  await page.mouse.up();
  const stroke = async () => (await valuesOf(page, id)).stroke;
  await expect.poll(stroke).toBe('#ff4000');
  expect(await undos(page)).toBe(before + 1);
  // Black has no hue, and the strip keeps the one there was.
  const hue = picker(page).getByRole('slider', { name: 'Hue' });
  await field.press('Shift+ArrowDown');
  for (let i = 0; i < 9; i++) await field.press('Shift+ArrowDown');
  await expect.poll(stroke).toBe('#000000');
  await expect(hue).toHaveAttribute('aria-valuetext', '15°');
  await picker(page)
    .getByRole('combobox', { name: 'How the color is written' })
    .selectOption('RGB');
  const blue = picker(page).getByRole('spinbutton', { name: 'Blue' });
  await blue.fill('255');
  await blue.press('Enter');
  await expect.poll(stroke).toBe('#0000ff');
  await page.keyboard.press('Escape');
  await expect(picker(page)).toHaveCount(0);
  // Picked lately, it is there to pick again.
  await outline(page).click();
  await expect(
    picker(page)
      .getByRole('region', { name: 'Picked lately' })
      .getByRole('button', { name: 'Color #0000ff' }),
  ).toBeVisible();
});

test('a color off the photo is the one that shows there, and Escape calls it off', async ({
  page,
}) => {
  const id = await withBox(page);
  await outline(page).click();
  const drop = picker(page).getByRole('button', {
    name: 'Pick from the photo',
  });
  await drop.click();
  const dropper = page.getByRole('button', {
    name: 'Pick a color from the photo',
  });
  await expect(dropper).toBeVisible();
  await expect(picker(page)).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(dropper).toHaveCount(0);
  await outline(page).click();
  await drop.click();
  await expect(dropper).toHaveAttribute('aria-busy', 'false');
  // The green of the shape itself, not the photo under it.
  await page.mouse.click(...(await spot(page, [600, 400])));
  await expect
    .poll(async () => (await valuesOf(page, id)).stroke)
    .toBe('#00aa00');
  await expect(dropper).toHaveCount(0);
});

test('a kept color is put on a gradient’s color, and all that follow it change as one', async ({
  page,
}) => {
  const id = await withBox(page, {
    fillStyle: 'gradient',
    fillEnd: '#ffffff',
    fillStops: [{ at: 50, color: '#888888' }],
  });
  const { id: brand } = (await call(page, 'swatches', {
    photoId: null,
    kind: 'swatch',
    action: 'set',
    id: null,
    name: 'Brand',
    swatch: { color: '#2244ff', global: true },
  })) as { id: string };
  await outline(page).click();
  await picker(page).getByRole('button', { name: 'Brand' }).click();
  await expect(outline(page)).toHaveAccessibleName('Outline color: Brand');
  await page.keyboard.press('Escape');
  await column(page).getByRole('button', { name: 'Color 2 at 50%' }).click();
  const stop = column(page).locator('[data-gradient] [data-color]');
  await stop.click();
  await picker(page).getByRole('button', { name: 'Brand' }).click();
  await expect(stop).toHaveAccessibleName('Color 2: Brand');
  await page.keyboard.press('Escape');
  await settle(page);

  const before = await undos(page);
  await call(page, 'swatches', {
    photoId: null,
    kind: 'swatch',
    action: 'set',
    id: brand,
    swatch: { color: '#ff0000' },
  });
  await settle(page);
  expect(await undos(page)).toBe(before + 1);
  const now = await valuesOf(page, id);
  expect(now.stroke).toBe('#ff0000');
  expect(now.fillStops).toEqual([{ at: 50, color: '#ff0000', swatch: brand }]);
  expect((await colorsAt(page, [[0.5, 0.5]]))[0]).toEqual([255, 0, 0]);
  await undo(page);
  await expect
    .poll(async () => (await valuesOf(page, id)).stroke)
    .toBe('#2244ff');

  // Changed by hand, it follows no more.
  await outline(page).click();
  const hex = picker(page).getByRole('textbox', { name: 'HEX' });
  await hex.fill('#123456');
  await expect(outline(page)).toHaveAccessibleName('Outline color: #123456');
  // And is kept by a press.
  await picker(page).getByRole('button', { name: 'Keep this color' }).click();
  await expect(
    picker(page)
      .getByRole('region', { name: 'Swatches' })
      .getByRole('button', { name: '#123456' }),
  ).toBeVisible();
});

test('swatches are named, put in groups, made to be followed, saved as a file and read from it', async ({
  page,
}) => {
  const id = await withBox(page);
  await page.keyboard.press('Escape');
  await column(page).locator('[data-feature="swatches"]').click();
  await column(page).getByRole('button', { name: 'New swatch' }).click();
  const made = column(page).locator('[data-swatch]');
  const name = made.getByRole('textbox', { name: 'Name' });
  await name.fill('Leaf');
  await name.press('Enter');
  await made.getByRole('textbox', { name: 'Group' }).fill('Garden');
  await page.keyboard.press('Enter');
  await expect(
    column(page)
      .getByRole('region', { name: 'Garden' })
      .getByRole('button', { name: 'Leaf' }),
  ).toBeVisible();
  // Five that go with it, as a group of their own; nothing on the photo changes.
  const guide = column(page).locator('[data-color-guide]');
  await guide.getByRole('combobox').selectOption('Triad');
  await guide.getByRole('button', { name: 'Keep as a group' }).click();
  await expect(
    column(page)
      .getByRole('region', { name: /^Triad #/ })
      .getByRole('button'),
  ).toHaveCount(5);
  expect((await valuesOf(page, id)).fill).toBe('#00aa00');

  const [file] = await Promise.all([
    page.waitForEvent('download'),
    column(page).getByRole('button', { name: 'Save as a file' }).click(),
  ]);
  expect(file.suggestedFilename()).toBe('area.ase');
  const path = await file.path();
  await column(page)
    .getByRole('region', { name: 'Garden' })
    .getByRole('button', { name: 'Leaf' })
    .click();
  if (!(await made.isVisible())) {
    await column(page).getByRole('button', { name: 'Leaf' }).click();
  }
  await made.getByRole('button', { name: 'Remove' }).click();
  await expect(column(page).getByRole('button', { name: 'Leaf' })).toHaveCount(
    0,
  );
  await column(page)
    .locator('input[type="file"]')
    .setInputFiles({
      name: 'garden.ase',
      mimeType: 'application/octet-stream',
      buffer: await (await import('node:fs/promises')).readFile(path),
    });
  await expect(
    column(page)
      .getByRole('region', { name: 'Garden' })
      .getByRole('button', { name: 'Leaf' }),
  ).toBeVisible();
  // A logo's SVG picked there gives its colors, not a picture.
  await column(page)
    .locator('input[type="file"]')
    .setInputFiles({
      name: 'logo.svg',
      mimeType: 'image/svg+xml',
      buffer: Buffer.from(
        '<svg xmlns="http://www.w3.org/2000/svg"><path fill="#0af"/></svg>',
      ),
    });
  await expect(
    column(page).getByRole('button', { name: '#00AAFF', exact: true }),
  ).toBeVisible();
});

test('each color used is turned into another by hand, all are moved together, and all go back', async ({
  page,
}) => {
  const one = await withBox(page, {
    placement: { x: 0.1, y: 0.25, width: 0.3, height: 0.5, rotation: 0 },
  });
  const two = await withBox(page, {
    fill: '#cc3300',
    stroke: '#0000ff',
    placement: { x: 0.6, y: 0.25, width: 0.3, height: 0.5, rotation: 0 },
  });
  await page.keyboard.press('Escape');
  await column(page).locator('[data-feature="recolor"]').click();
  const used = () =>
    column(page)
      .locator('[data-used]')
      .evaluateAll((all) => all.map((each) => each.getAttribute('data-used')));
  expect(await used()).toEqual(['#cc3300', '#0000ff', '#00aa00']);
  const before = await undos(page);
  const colors = async () => {
    const [a, b] = [await valuesOf(page, one), await valuesOf(page, two)];
    return [a.fill, a.stroke, b.fill, b.stroke];
  };
  await column(page)
    .getByRole('button', { name: '#cc3300 becomes: #cc3300' })
    .click();
  const hex = picker(page).getByRole('textbox', { name: 'HEX' });
  // By way of a color there is already, the two never become one.
  await hex.fill('#0000ff');
  await hex.fill('#ffcc00');
  await page.keyboard.press('Escape');
  await expect
    .poll(colors)
    .toEqual(['#00aa00', '#ffcc00', '#ffcc00', '#0000ff']);
  expect(await undos(page)).toBe(before + 1);
  expect(await used()).toEqual(['#cc3300', '#0000ff', '#00aa00']);

  const hue = column(page).getByRole('spinbutton', { name: 'Hue' });
  await hue.fill('120');
  await hue.press('Enter');
  // The one turned by hand stays what it was turned into.
  await expect
    .poll(colors)
    .toEqual(['#0000aa', '#ffcc00', '#ffcc00', '#ff0000']);
  await column(page).getByRole('button', { name: 'As they were' }).click();
  await expect
    .poll(colors)
    .toEqual(['#00aa00', '#cc3300', '#cc3300', '#0000ff']);

  // Of the layer selected alone.
  await call(page, 'select', { photoId: null, id: one, same: null });
  await column(page).locator('[data-recolor-this]').click();
  expect(await used()).toEqual(['#00aa00', '#cc3300']);
});

test('a look is kept, put on another layer, and changes both when it is made anew', async ({
  page,
}) => {
  const one = await withBox(page, {
    placement: { x: 0.1, y: 0.25, width: 0.3, height: 0.5, rotation: 0 },
  });
  const styles = column(page).locator('[data-styles]');
  await styles.getByRole('button', { name: 'Keep this look' }).click();
  const name = styles.getByRole('textbox', { name: 'Name' });
  await name.fill('Sign');
  await name.press('Enter');
  const two = await withBox(page, {
    fill: '#ffffff',
    stroke: '#000000',
    placement: { x: 0.6, y: 0.25, width: 0.3, height: 0.5, rotation: 0 },
  });
  const sign = styles.getByRole('button', { name: 'Sign' });
  await sign.click();
  await expect(sign).toHaveAttribute('aria-pressed', 'true');
  await expect
    .poll(async () => (await valuesOf(page, two)).fill)
    .toBe('#00aa00');
  // Nothing to make it anew from, until this one looks otherwise.
  const anew = styles.getByRole('button', { name: 'Make it like this layer' });
  await expect(anew).toHaveCount(0);
  await outline(page).click();
  await picker(page).getByRole('textbox', { name: 'HEX' }).fill('#0000ff');
  await page.keyboard.press('Escape');
  await anew.click();
  await expect
    .poll(async () => (await valuesOf(page, one)).stroke)
    .toBe('#0000ff');
  await expect(anew).toHaveCount(0);
  await styles.getByRole('button', { name: 'Let go of it' }).click();
  await expect(sign).toHaveAttribute('aria-pressed', 'false');
});
