import { colorsAt, near } from '../engine/agent';
import { valuesOf } from '../engine/develop';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  LONG_NAME,
  layoutChanges,
  measureLayout,
  settle,
  test,
  ui,
  wrappedLabels,
} from '../fixtures';
import { toolIds } from '../screens/add-sheet';
import { valuesButton } from '../screens/column';
import { FIELDS, fields } from './color';
import { open, undoOnce } from './develop';
import {
  addLuts,
  cellOf,
  gridOf,
  lookedAt,
  lutFile,
  openLuts,
  strengthOf,
  tinted,
  undoButton,
} from './lut';

/*
 * LUTs on a phone (docs/build/items/S-13.md): the grid in the value sheet,
 * where a finger's press both looks and puts on, and several pressed in a
 * row are one undo.
 */

test('the grid stands in the sheet, a press puts one on, and any number of them are one undo', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await page.goto('/');
  await open(page, fields());
  await openLuts(page);
  const sheet = await ui(page).column.boundingBox();
  const stage = await ui(page).stage.boundingBox();
  await addLuts(
    page,
    [0.2, 0.8, 1.6].map((red, i) =>
      lutFile(`Look ${i + 1}`, tinted([red, 1, 1]), { size: 33 }),
    ),
  );
  for (const name of ['Look 1', 'Look 2', 'Look 3']) {
    await cellOf(page, name).tap();
    await expect
      .poll(
        async () =>
          ((await valuesOf(page, 'layer:lut'))?.lut as { name: string })?.name,
      )
      .toBe(name);
    // Slowly: how long is between them doesn't matter.
    await page.waitForTimeout(1200);
  }
  expect(await toolIds(page)).toEqual(['layer:lut']);
  await expect.poll(() => lookedAt(page)).toBeNull();
  const [r, g, b] = FIELDS.skin.color;
  const light = (r + g + b) / 3;
  const wanted = [
    r * 0.4 + light * 1.6 * 0.6,
    g * 0.4 + light * 0.6,
    b * 0.4 + light * 0.6,
  ];
  const [made] = await colorsAt(page, [FIELDS.skin.at]);
  expect(
    near(
      made,
      wanted.map((v) => Math.min(255, v)),
      4,
    ),
  ).toBe(true);
  // The photo and the sheet are where they were.
  expect(await ui(page).column.boundingBox()).toEqual(sheet);
  expect(await ui(page).stage.boundingBox()).toEqual(stage);

  // The strength stays in reach however far it is scrolled.
  await cellOf(page, 'Look 3').scrollIntoViewIfNeeded();
  await expect(strengthOf(page)).toBeInViewport();
  // Done: back at the values, in the sheet.
  await ui(page).column.getByRole('button', { name: 'Done' }).tap();
  await expect(gridOf(page)).toHaveCount(0);
  await expect(
    ui(page).column.getByRole('region', { name: 'Light and color' }),
  ).toBeVisible();
  await ui(page).column.getByRole('button', { name: 'Done' }).tap();
  await expect(valuesButton(page)).toBeVisible();
  await undoOnce(page);
  await expect.poll(() => toolIds(page)).toEqual([]);
  await expect(undoButton(page)).toBeDisabled();
});

for (const path of ['/', '/ko']) {
  test(`${path}: a long name is whole, a finger has its room, and nothing moves for a press`, async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await page.goto(path);
    await open(page, fields(LONG_NAME));
    await openLuts(page);
    const long = LONG_NAME.replace('.png', '');
    await addLuts(page, [
      lutFile(long, tinted([1, 0.5, 1])),
      lutFile('Cold', tinted([0.4, 1, 1.6])),
    ]);
    await expect(cellOf(page, long)).toBeAttached();
    await cellOf(page, 'Cold').scrollIntoViewIfNeeded();
    await settle(page);
    await expectNoHorizontalOverflow(page);
    await expectNoCutText(page, path);
    expect(await wrappedLabels(page)).toEqual([]);
    for (const button of await cellOf(page, 'Cold').getByRole('button').all()) {
      const box = await button.boundingBox();
      expect(
        Math.min(box?.width ?? 0, box?.height ?? 0),
      ).toBeGreaterThanOrEqual(44);
    }
    const cells = '[role="gridcell"], [role="row"]';
    const before = await measureLayout(page, cells);
    await cellOf(page, 'Cold').tap();
    await expect.poll(() => toolIds(page)).toEqual(['layer:lut']);
    await settle(page);
    expect(layoutChanges(before, await measureLayout(page, cells))).toEqual([]);
  });
}
