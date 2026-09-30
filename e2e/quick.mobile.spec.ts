import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  LONG_NAME,
  openWithPicker,
  photo,
  test,
} from './fixtures';

test.use({ view: 'quick' });

test('Quick on a phone: one column, nothing cut or sideways, Download in reach', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.getByRole('navigation', { name: 'Sections' })).toBeHidden();
  await openWithPicker(page, [photo(`${LONG_NAME}.png`, 640, 400)]);
  const recipes = page.getByRole('region', { name: 'Recipes' });
  await recipes
    .getByRole('button', { name: 'Golden Hour', exact: true })
    .click();
  const panel = page.getByRole('complementary', { name: 'Adjust' });
  await expect(
    panel.getByRole('heading', { name: 'Golden Hour' }),
  ).toBeVisible();

  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page, 'in Quick');
  // Pinned to the bottom of the screen while the page scrolls.
  const download = panel.getByRole('button', { name: 'Download', exact: true });
  await expect(download).toBeInViewport({ ratio: 1 });

  // Scrolled to the end, the last thing in the panel sits above the bar.
  const last = panel.getByRole('button', { name: 'See every step in Pro' });
  await last.scrollIntoViewIfNeeded();
  await page.mouse.wheel(0, 5000);
  const saveFor = panel.getByRole('group', { name: 'Save for' });
  await expect
    .poll(async () => {
      const [a, b] = [await last.boundingBox(), await saveFor.boundingBox()];
      return !!a && !!b && a.y + a.height <= b.y;
    })
    .toBe(true);
  await expect(download).toBeInViewport({ ratio: 1 });
});
