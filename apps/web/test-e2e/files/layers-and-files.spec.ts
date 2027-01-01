import { addLayer, box, call, colorsAt, exported } from '../engine/agent';
import {
  expect,
  expectNoCutText,
  openWithPicker,
  settle,
  solidPhoto,
  test,
  ui,
  zipNames,
} from '../fixtures';
import { steps } from '../screens/add-sheet';

/*
 * Several photos as the layers of one, and every layer a file of its own
 * (docs/build/items/N-23.md).
 */

test('open photos as the layers of a new one, pixel for pixel, the first on top, an edited one as it is', async ({
  page,
}) => {
  await page.goto('/');
  await openWithPicker(page, [
    solidPhoto('red.png', 200, 100, [200, 40, 40]),
    solidPhoto('green.png', 300, 300, [40, 160, 60]),
    solidPhoto('blue.png', 600, 200, [40, 60, 200]),
  ]);
  await settle(page);
  // The one shown last is edited: gray.
  await addLayer(page, 'layer:black-white', {});
  await settle(page);
  await ui(page)
    .column.getByRole('button', { name: 'Photo', exact: true })
    .or(ui(page).layerRows.last().getByRole('button').first())
    .first()
    .click();
  await page.keyboard.press('ControlOrMeta+k');
  await page.keyboard.type('open photos as layers');
  await page.keyboard.press('Enter');
  await expect(ui(page).topBar.getByRole('heading')).toHaveText(
    'red in layers.png',
  );
  await settle(page);
  await expect(ui(page).layerRows).toHaveCount(3 + 1);
  await expect(ui(page).layerRows.first()).toContainText('red');
  // As large as the widest and the tallest: 600 × 300.
  const { bytes } = await exported(page);
  expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20)]).toEqual([600, 300]);
  const [middle, over, top, [r, g, b]] = await colorsAt(page, [
    [0.5, 0.5],
    [0.5, 0.25],
    [0.5, 0.05],
    [0.1, 0.5],
  ]);
  expect([middle, over, top]).toEqual([
    [200, 40, 40],
    [40, 160, 60],
    [40, 160, 60],
  ]);
  expect([g, b]).toEqual([r, r]);
  expect(r).toBeLessThan(200);
  // Theirs stay as they were, and the three are open beside it.
  await expect(page.locator('[data-open-photo]')).toHaveCount(4);
  await expectNoCutText(page, 'the layers');
});

test('an agent puts photos on layers, and is told which step each is', async ({
  page,
}) => {
  await page.goto('/');
  await openWithPicker(page, [
    solidPhoto('red.png', 200, 100, [200, 40, 40]),
    solidPhoto('green.png', 100, 200, [40, 160, 60]),
  ]);
  await settle(page);
  const { photos } = await call(page, 'list_photos', {});
  const ids = (photos as { photoId?: string; id?: string }[]).map(
    (photo) => photo.photoId ?? photo.id,
  );
  const made = await call(page, 'merge_photos', {
    photoIds: ids,
    kind: 'layers',
    reference: null,
    settings: null,
  });
  expect(made).toMatchObject({ width: 200, height: 200, leftOut: [] });
  await settle(page);
  const on = (await steps(page)).filter(
    ({ toolId }) => toolId === 'layer:bitmap',
  );
  expect(on).toHaveLength(2);
  expect((made.stepIds as string[]).length).toBe(2);
});

test('every layer that shows is made a file of its own, by its name', async ({
  page,
}) => {
  await page.goto('/');
  await openWithPicker(page, [solidPhoto('photo.png', 400, 300, [90, 90, 90])]);
  await settle(page);
  await addLayer(page, 'layer:shape', { placement: box(0.1, 0.1, 0.2, 0.2) });
  await addLayer(page, 'layer:text', { text: 'Title' });
  await addLayer(page, 'layer:adjust', { exposure: 0.3 });
  await page.keyboard.press('ControlOrMeta+k');
  await page.keyboard.type('layers to files');
  await page.keyboard.press('Enter');
  const zip = await exported(page, { format: 'slices' });
  const names = zipNames(zip.bytes);
  expect(names).toHaveLength(2);
});
