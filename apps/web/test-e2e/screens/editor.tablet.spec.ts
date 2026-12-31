import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  LONG_NAME,
  openWithPicker,
  photo,
  settle,
  test,
  ui,
  wrappedLabels,
} from '../fixtures';
import { expectFingerSized } from '../polish';
import { boxAt, openValues, put } from './column';

/*
 * The editor on a tablet held upright (docs/build/items/S-01.md): the
 * column under the photo, its layers on the left and all of what is
 * selected beside them, the small dock right over it; no hand tool and no
 * zoom (two fingers move the view), and a finger's room everywhere.
 */

test('the column stands under the photo, the dock over it, for a finger', async ({
  page,
}) => {
  await page.goto('/');
  await openWithPicker(page, [photo('photo.png', 640, 800)]);
  const { dock, topBar, layers, column } = ui(page);
  await expect(topBar.getByRole('heading', { level: 1 })).toHaveText(
    'photo.png',
  );
  await expect(dock.getByRole('button', { name: 'Hand tool' })).toBeHidden();
  await expect(topBar.getByRole('toolbar', { name: 'Zoom' })).toBeHidden();
  const [below, stack, over] = await Promise.all([
    column.boundingBox(),
    layers.boundingBox(),
    dock.boundingBox(),
  ]);
  if (!below || !stack || !over) throw new Error('not laid out');
  expect(below).toEqual({ x: 0, y: 1180 - 340, width: 820, height: 340 });
  // And the line at the edge of the tabs it is under.
  expect(stack.width).toBe(220 - 1);
  expect(stack.x).toBe(0);
  expect(over.y + over.height).toBe(below.y - 20);
  // The first of the photo's values in it, two by two, nothing to scroll.
  for (const name of ['Exposure', 'Contrast', 'Highlights', 'Shadows']) {
    await expect(
      column.getByRole('spinbutton', { name, exact: true }),
    ).toBeInViewport({ ratio: 1 });
  }
  await expectFingerSized({ dock: dock.getByRole('button') });
  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page, 'the editor on a tablet');
});

for (const [path, language] of [
  ['/', 'English'],
  ['/ko', 'Korean'],
] as const) {
  test(`whatever is taken or selected shows there, whole, the photo where it was, in ${language}`, async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await page.goto(path);
    await openWithPicker(page, [photo(LONG_NAME, 640, 800)]);
    const { selectionBar, stage, column } = ui(page);
    await settle(page);
    const at = await stage.boundingBox();
    const check = async (what: string) => {
      await settle(page);
      expect(await stage.boundingBox(), what).toEqual(at);
      await expectNoCutText(page, `${what}, ${language}`);
      await expectNoHorizontalOverflow(page);
      expect(await wrappedLabels(page), what).toEqual([]);
      const buttons = column.locator(
        'button:not([aria-label*="does"], [aria-label*="works"], [aria-label*="설명"], [aria-label*="help"], [aria-label*="도움말"], [data-slot="help-tip"]):visible',
      );
      expect(await buttons.count(), what).toBeGreaterThan(0);
    };
    for (const [key, bar] of [
      ['b', 'brush'],
      ['j', 'erase'],
      ['c', 'crop'],
      ['t', 'text'],
    ]) {
      await page.keyboard.press(key);
      await expect(selectionBar).toHaveAttribute('data-bar', bar);
      await check(bar);
    }
    await put(page, 'layer:shape', boxAt(0.1, 0.1));
    await check('a shape');
    await put(page, 'layer:selective-color');
    await openValues(page);
    await check('an effect');
  });
}

test('folded it leaves the dock alone, a tool with options opens it, and an effect too', async ({
  page,
}) => {
  await page.goto('/');
  await openWithPicker(page, [photo('photo.png', 640, 800)]);
  const { dock, column, topBar } = ui(page);
  await topBar.getByRole('button', { name: 'Hide the properties' }).click();
  await expect(column).toHaveCount(0);
  await expect
    .poll(async () => {
      const box = await dock.boundingBox();
      return box && box.y + box.height;
    })
    .toBe(1160);
  await page.keyboard.press('c');
  await expect(column.getByRole('region', { name: 'Crop' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(column).toHaveCount(0);
  await dock.getByRole('button', { name: 'Add' }).click();
  const sheet = page.getByRole('dialog', { name: 'Add' });
  await sheet.getByRole('combobox').fill('curves');
  await sheet.getByRole('option', { name: 'Curves' }).click();
  await expect(column.getByRole('region', { name: 'Curves' })).toBeVisible();
});
