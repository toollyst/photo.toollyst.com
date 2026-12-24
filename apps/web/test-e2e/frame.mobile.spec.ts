import { closeValues, onPhoto, openValues } from './column';
import { expect, settle, test, ui } from './fixtures';
import {
  expectAside,
  expectRoom,
  onAPhone,
  openShapes,
  SHAPES,
  share,
  showShape,
} from './frame';

/* The room a phone leaves the photo, its sheet up or not (docs/build/items/S-01.md). */

for (const { size, usual, sheet } of [
  {
    size: [390, 844],
    usual: ['358×239', '358×201', '358×537'],
    sheet: ['358×239', '358×201', '265×398'],
  },
  {
    size: [360, 640],
    usual: ['328×219', '328×184', '268×402'],
    sheet: ['328×219', '328×184', '184×276'],
  },
] as const) {
  onAPhone(size, usual, sheet);
}

test.describe('the open photos', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('stand under the top bar, and take their own room', async ({ page }) => {
    await page.goto('/');
    await openShapes(page);
    const strip = page.locator('[data-strip]');
    expect((await strip.boundingBox())?.height).toBe(48);
    for (const [index, [usual, sheet]] of [
      ['358×239', '358×239'],
      ['358×201', '358×201'],
      ['358×537', '233×350'],
    ].entries()) {
      await showShape(page, index);
      await expectRoom(page, usual, SHAPES[index][0]);
      await openValues(page);
      await expectRoom(page, sheet, `${SHAPES[index][0]}, its values up`);
      expect(await share(page)).toBeGreaterThanOrEqual(0.4);
      await closeValues(page);
    }
    // Folded, the top bar says which this is, and brings them back.
    await strip.getByRole('button', { name: 'Hide the open photos' }).click();
    await expect(strip).toHaveCount(0);
    await ui(page)
      .topBar.getByRole('button', { name: 'Open photos, 3/3' })
      .click();
    await expect(strip).toBeVisible();
  });

  test('on a low phone, behind their number', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await page.goto('/');
    await openShapes(page);
    await expect(page.locator('[data-strip]')).toHaveCount(0);
    await ui(page)
      .topBar.getByRole('button', { name: 'Open photos, 3/3' })
      .click();
    await page.getByRole('button', { name: '0.png', exact: true }).click();
    await expect(ui(page).stage.getByText('0.png')).toBeVisible();
    await settle(page);
    await expectRoom(page, '328×219', SHAPES[0][0]);
  });
});

test('zoomed in, the dock, the row over it and the open photos are out of the way of what is dragged', async ({
  page,
}) => {
  await page.goto('/');
  await expectAside(page, (page) => ({
    dock: ui(page).dock,
    row: page.locator('[data-phone-floor]'),
    strip: page.locator('[data-strip]'),
  }));
  // So is the sheet of values, and it comes back up.
  await openValues(page);
  const { column } = ui(page);
  const at = await onPhoto(page, 0.5, 0.5);
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  await page.mouse.move(at.x + 12, at.y + 8, { steps: 4 });
  await expect(column).toHaveCSS('opacity', '0');
  await page.mouse.up();
  await expect(column).toHaveCSS('opacity', '1');
});
