import { addLayer, exported, newCanvas, setValues } from '../engine/agent';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  openWithPicker,
  settle,
  test,
  ui,
  wrappedLabels,
} from '../fixtures';
import { undos } from '../masks/mask';
import { addByTyping, scene } from '../screens/add-sheet';
import { tableOf, valuesOf, withFewColors } from './few-colors';

/*
 * The photo in few colors, by hand (docs/build/items/N-25.md): its table is
 * in the column, each color pressed to be another, kept or clear; or it is
 * one's own, from swatches, a file or a list pasted.
 */

test('added from the sheet, its table shows and follows how many there are', async ({
  page,
}) => {
  await page.goto('/');
  await openWithPicker(page, [scene()]);
  await addByTyping(page, 'few colors');
  const { part, colors, all } = tableOf(page);
  await expect(part).toBeVisible();
  await expect.poll(async () => (await all()).length).toBeGreaterThan(1);
  await expect.poll(async () => (await all()).length).toBeLessThanOrEqual(32);
  const count = ui(page).column.getByRole('spinbutton', {
    name: 'How many colors',
  });
  await count.fill('4');
  await count.press('Enter');
  await expect(colors).toHaveCount(4);
  await settle(page);
  await expectNoHorizontalOverflow(page);
});

test('a color is made another, clear or kept, each one undo, and the others stay', async ({
  page,
}) => {
  await page.goto('/');
  await openWithPicker(page, [scene()]);
  const id = await withFewColors(page, { count: 8 });
  const { part, colors, picked, all, drawn } = tableOf(page);
  await expect(colors).toHaveCount(8);
  const before = await all();
  const start = await undos(page);

  await colors.nth(3).click();
  await expect(picked).toHaveAttribute('data-color-of-table', before[3]);
  await picked.getByRole('button', { name: /becomes/ }).click();
  const hex = page
    .locator('[data-color-picker]')
    .getByRole('textbox', { name: 'Hex' });
  await hex.fill('ff00aa');
  await hex.press('Enter');
  await page.keyboard.press('Escape');
  await expect.poll(async () => (await drawn())[3]).toBe('#ff00aa');
  expect(await all()).toEqual(before);
  expect((await valuesOf(page, id)).table).toEqual([
    { color: before[3], as: '#ff00aa' },
  ]);
  expect(await undos(page)).toBe(start + 1);
  await settle(page);
  expect(await all()).toEqual(before);

  // Kept as it is now, whatever the picture becomes.
  await colors.nth(6).click();
  const keep = picked.getByRole('button', { name: 'Hold this color' });
  await keep.click();
  await expect(keep).toHaveAttribute('aria-pressed', 'true');
  await setValues(page, id, { count: 5 });
  await expect(colors).toHaveCount(5);
  expect(await all()).toContain(before[6]);
  expect(await drawn()).toContain('#ff00aa');
  await setValues(page, id, { count: 8 });
  await expect.poll(all).toEqual(before);

  // Back to what it was of the picture's.
  await colors.nth(3).click();
  await picked.getByRole('button', { name: `Back to ${before[3]}` }).click();
  await expect.poll(async () => (await drawn())[3]).toBe(before[3]);

  // One Tab to them all, the arrows between, Enter to take one in hand.
  await colors.nth(3).focus();
  await page.keyboard.press('ArrowRight');
  await expect(colors.nth(4)).toBeFocused();
  await page.keyboard.press('Home');
  await expect(colors.nth(0)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(picked).toHaveAttribute('data-color-of-table', before[0]);
  expect(await part.locator('button[data-of][tabindex="0"]').count()).toBe(1);
});

test('one’s own colors: from the picture’s, added, taken out, pasted, from a file', async ({
  page,
}) => {
  await page.goto('/');
  await openWithPicker(page, [scene()]);
  const id = await withFewColors(page, { count: 6 });
  const { part, colors, picked, all } = tableOf(page);
  await expect(colors).toHaveCount(6);
  const chosen = await all();
  await part.getByRole('button', { name: 'My colors' }).click();
  await expect.poll(async () => (await valuesOf(page, id)).from).toBe('own');
  expect(await all()).toEqual(chosen);

  await colors.nth(0).click();
  await picked.getByRole('button', { name: 'Remove' }).click();
  await expect(colors).toHaveCount(5);
  await part.getByRole('button', { name: 'Add color' }).click();
  await expect(colors).toHaveCount(6);
  await expect(picked).toHaveAttribute('data-color-of-table', '#808080');

  const before = await undos(page);
  const list = part.getByRole('textbox', { name: 'Paste a list of colors' });
  await list.evaluate((field) => {
    const data = new DataTransfer();
    data.setData('text', 'Night #102030\n#fff\ngold\n#102030');
    field.dispatchEvent(
      new ClipboardEvent('paste', {
        clipboardData: data,
        bubbles: true,
        cancelable: true,
      }),
    );
  });
  await expect.poll(all).toEqual(['#102030', '#ffffff', '#ffd700']);
  expect(await undos(page)).toBe(before + 1);
  await list.fill('tomato, rgb(0 0 0)');
  await list.press('Enter');
  await expect.poll(all).toEqual(['#ff6347', '#000000']);
  await expect(list).toHaveValue('');
  await list.fill('nothing here');
  await list.press('Enter');
  await expect(page.getByText('No colors were found in it.')).toBeVisible();

  await part.locator('input[type="file"]').setInputFiles({
    name: 'site.css',
    mimeType: 'text/css',
    buffer: Buffer.from('a { color: #1e90ff; background: #fafafa }'),
  });
  await expect.poll(all).toEqual(['#1e90ff', '#fafafa']);

  // Kept as the photo's swatches, and taken from them on another day.
  await part.getByRole('button', { name: 'Keep as swatches' }).click();
  await expect(page.getByText('2 swatches added')).toBeVisible();
  await list.fill('#000 #fff #f00');
  await list.press('Enter');
  await expect(colors).toHaveCount(3);
  await part.getByRole('button', { name: 'From swatches' }).click();
  await expect.poll(all).toEqual(['#1e90ff', '#fafafa']);

  await part.getByRole('button', { name: 'The picture' }).click();
  await expect.poll(all).toEqual(chosen);
});

test('two colors are parted under how light the picture is', async ({
  page,
}) => {
  await page.goto('/');
  await openWithPicker(page, [scene()]);
  const id = await withFewColors(page, { look: 'two', mixing: 'none' });
  const { column } = ui(page);
  await expect(column.locator('[data-threshold]')).toBeVisible();
  await expect(tableOf(page).part).toHaveCount(0);
  const level = column.getByRole('spinbutton', { name: 'Level' });
  await expect(level).toHaveCount(1);
  await level.fill('200');
  await level.press('Enter');
  await expect.poll(async () => (await valuesOf(page, id)).level).toBe(200);
});

test('a PNG-8 of it has the colors that show, and no others', async ({
  page,
}) => {
  await page.goto('/');
  await newCanvas(page, 300, 200, '#ffffff');
  await addLayer(page, 'layer:gradient', {
    from: '#102060',
    to: '#f0d0a0',
    mix: 'source-over',
    reach: 100,
  });
  await addLayer(page, 'layer:encode', { format: 'image/png', png8: true });
  await withFewColors(page, { count: 12 });
  const { colors, all } = tableOf(page);
  await expect(colors).toHaveCount(12);
  await settle(page);
  const table = await all();
  const file = await exported(page);
  const found = await page.evaluate(async (data) => {
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
    const bitmap = await createImageBitmap(new Blob([bytes]));
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('no canvas');
    context.drawImage(bitmap, 0, 0);
    const { data: pixels } = context.getImageData(
      0,
      0,
      bitmap.width,
      bitmap.height,
    );
    const names = new Set<string>();
    for (let i = 0; i < pixels.length; i += 4) {
      names.add(
        `#${[0, 1, 2].map((c) => pixels[i + c].toString(16).padStart(2, '0')).join('')}`,
      );
    }
    return [...names].sort();
  }, file.bytes.toString('base64'));
  expect(found).toEqual([...table].sort());
});

for (const [path, theme] of [
  ['/', 'dark'],
  ['/ko', 'light'],
] as const) {
  test(`fits the column: ${path}, ${theme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    await page.goto(path);
    await openWithPicker(page, [scene()]);
    await withFewColors(page, { count: 256 });
    const { colors } = tableOf(page);
    await expect.poll(() => colors.count()).toBeGreaterThan(60);
    await colors.nth(20).click();
    await expectNoCutText(page, `${path} few colors`);
    await expectNoHorizontalOverflow(page);
    expect(await wrappedLabels(page)).toEqual([]);
  });
}
