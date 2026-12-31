import { expect, openWithPicker, photo, settle, test, ui } from '../fixtures';
import {
  expectAside,
  expectRoom,
  openShapes,
  SHAPES,
  showShape,
} from './frame';

/* The room a tablet leaves the photo, held either way (docs/build/items/S-01.md). */

for (const [width, height, sizes, folded, withStrip] of [
  [
    1180,
    820,
    ['852×568', '852×479', '405×608'],
    ['912×608', '1081×608', '405×608'],
    ['804×536', '852×479', '357×536'],
  ],
  [
    820,
    1180,
    ['772×515', '772×434', '419×628'],
    ['772×515', '772×434', '645×968'],
    ['772×515', '772×434', '371×556'],
  ],
] as const) {
  test.describe(`${width}×${height}`, () => {
    test.use({ viewport: { width, height } });

    for (const [index, [shape, wide, tall]] of SHAPES.entries()) {
      test(`a ${shape} photo has its room, the column there and folded`, async ({
        page,
      }) => {
        await page.goto('/');
        await openWithPicker(page, [photo('photo.png', wide, tall)]);
        const { column, topBar } = ui(page);
        await expect(column).toBeVisible();
        await settle(page);
        await expectRoom(page, sizes[index], 'the column there');
        await topBar
          .getByRole('button', { name: 'Hide the properties' })
          .click();
        await expect(column).toHaveCount(0);
        await settle(page);
        await expectRoom(page, folded[index], 'folded');
      });
    }

    test('the open photos take their own room', async ({ page }) => {
      await page.goto('/');
      await openShapes(page);
      for (const [index, size] of withStrip.entries()) {
        await showShape(page, index);
        await expectRoom(page, size, SHAPES[index][0]);
      }
    });
  });
}

test('zoomed in, the dock and the open photos are out of the way of what is dragged', async ({
  page,
}) => {
  await page.goto('/');
  await expectAside(page, (page) => ({
    dock: ui(page).dock,
    strip: page.locator('[data-strip]'),
  }));
});
