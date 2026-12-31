import { expect, openWithPicker, test, ui } from '../fixtures';
import { expectAllNamed, tabTo } from '../keyboard';
import { scene, steps, toolIds } from './add-sheet';
import { boxAt, put } from './column';

/*
 * The editor by the keyboard alone (docs/build/items/S-01.md): every part of
 * its frame reached by Tab, and everything pressed or set in it named.
 */

test('a tool, its options, a value, a feature, a layer, another photo and the column’s width, by Tab and keys', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.goto('/');
  await openWithPicker(page, [scene(), scene(640, 400, 'two.png')]);
  const { dock, column, selectionBar, stage, layerRows } = ui(page);
  await expectAllNamed(page, 'the photo');

  await tabTo(page, dock.getByRole('button', { name: 'Brush' }));
  await page.keyboard.press('Enter');
  await expect(selectionBar).toHaveAttribute('data-bar', 'brush');
  await expectAllNamed(page, 'the brush');
  const size = selectionBar
    .getByRole('group', { name: 'Brush size' })
    .getByRole('slider');
  await tabTo(page, size);
  const px = (await size.getAttribute('aria-valuetext')) ?? '';
  await page.keyboard.press('ArrowRight');
  await expect(size).toHaveAttribute(
    'aria-valuetext',
    `${Number.parseInt(px, 10) + 1} px`,
  );
  await page.keyboard.press('Escape');
  await expect(selectionBar).toHaveAttribute('data-bar', 'photo');

  await tabTo(
    page,
    column.getByRole('spinbutton', { name: 'Brightness', exact: true }),
  );
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('25');
  await expect
    .poll(async () => (await steps(page))[0]?.values?.brightness)
    .toBe(25);

  const set = await steps(page);
  await tabTo(page, column.locator('[data-feature="auto-settings"]'));
  await page.keyboard.press('Enter');
  await expect.poll(() => steps(page)).not.toEqual(set);

  await tabTo(page, column.getByRole('button', { name: 'All features' }));
  await page.keyboard.press('Enter');
  await expectAllNamed(page, 'all features');
  await tabTo(page, column.locator('[data-tool="crop"]'));
  await page.keyboard.press('Enter');
  await expect(selectionBar).toHaveAttribute('data-bar', 'crop');
  await expectAllNamed(page, 'Crop');
  await page.keyboard.press('Escape');

  await put(page, 'layer:shape', boxAt(0.1, 0.1));
  await expectAllNamed(page, 'a shape');
  await tabTo(page, layerRows.last().getByRole('button').first());
  await page.keyboard.press('Enter');
  await expect(selectionBar).toHaveAttribute('data-bar', 'photo');

  const edge = column.getByRole('separator', {
    name: 'Width of the properties',
  });
  const wide = Number(await edge.getAttribute('aria-valuenow'));
  await tabTo(page, edge);
  await page.keyboard.press('ArrowLeft');
  await expect(edge).toHaveAttribute('aria-valuenow', String(wide + 16));

  const other = page
    .locator('[data-strip]')
    .getByRole('button', { name: 'scene.png', exact: true });
  await tabTo(page, other);
  await page.keyboard.press('Enter');
  await expect(stage.getByText('scene.png', { exact: true })).toBeVisible();
  expect(await toolIds(page)).toEqual([]);
});
