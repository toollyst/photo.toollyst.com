import { openImage } from '../engine/agent';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  LONG_NAME,
  settle,
  test,
  ui,
  wrappedLabels,
} from '../fixtures';
import { toolIds } from '../screens/add-sheet';
import { openGroup, put } from '../screens/column';
import { fields } from './color';
import { open } from './develop';
import { addLuts, cellOf, gridOf, lutFile, openLuts, tinted } from './lut';

/*
 * LUTs and Match color on a tablet held up (docs/build/items/S-13.md): in
 * the column under the photo, which stays where it is.
 */

test('the LUT group is between Color and Effects, and its grid leaves the photo where it is', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await page.goto('/');
  await open(page, fields(LONG_NAME));
  const heads = ui(page)
    .column.getByRole('region', { name: 'Light and color' })
    .locator('h3 > button');
  expect((await heads.allInnerTexts()).slice(0, 4)).toEqual([
    'Light',
    'Color',
    'LUT',
    'Effects',
  ]);
  const at = await ui(page).stage.boundingBox();
  await openLuts(page);
  await addLuts(page, [
    lutFile(LONG_NAME, tinted([1, 0.5, 1])),
    lutFile('Cold', tinted([0.4, 1, 1.6])),
  ]);
  await cellOf(page, 'Cold').tap();
  await expect.poll(() => toolIds(page)).toEqual(['layer:lut']);
  expect(await ui(page).stage.boundingBox()).toEqual(at);
  await settle(page);
  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page, 'the grid');
  expect(await wrappedLabels(page)).toEqual([]);
  await ui(page).column.getByRole('button', { name: 'Done' }).tap();
  await expect(gridOf(page)).toHaveCount(0);
  await expect(
    (await openGroup(page, 'LUT')).locator('[data-lut]'),
  ).toBeVisible();
});

test('Match color shows the reference and its frame under the photo', async ({
  page,
}) => {
  await page.goto('/');
  await openImage(page, fields(LONG_NAME));
  await openImage(page, fields('mine.png'));
  await put(page, 'layer:match');
  const part = ui(page).column.locator('[data-match]');
  await expect(part.locator('[data-reference-frame]')).toBeVisible();
  await settle(page);
  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page, 'the part');
  expect(await wrappedLabels(page)).toEqual([]);
});
