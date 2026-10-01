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
  const last = panel.getByRole('button', { name: 'See every layer in Pro' });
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

test('Adjust on the photo takes a phone to the settings', async ({ page }) => {
  await page.goto('/');
  await openWithPicker(page, [photo('photo.png', 640, 400)]);
  const stage = page.getByRole('region', { name: 'Photo', exact: true });
  const adjust = stage.getByRole('button', { name: 'Adjust' });
  // Nothing to adjust before a recipe is picked.
  await expect(adjust).toBeHidden();

  await page
    .getByRole('region', { name: 'Recipes' })
    .getByRole('button', { name: 'Golden Hour', exact: true })
    .click();
  const panel = page.getByRole('complementary', { name: 'Adjust' });
  const warmth = panel.getByRole('spinbutton', { name: 'Warmth' });
  const saveFor = panel.getByRole('group', { name: 'Save for' });
  const above = async () => {
    const [a, b] = [await warmth.boundingBox(), await saveFor.boundingBox()];
    return !!a && !!b && a.y >= 0 && a.y + a.height <= b.y;
  };
  expect(await above()).toBe(false);

  await adjust.click();
  await expect.poll(above).toBe(true);
});

test('on a phone, Quick gets back to Start from a photo', async ({ page }) => {
  await page.goto('/');
  await openWithPicker(page, [photo('phone.png')]);
  const nav = page.getByRole('navigation', { name: 'Quick' });
  await expect(nav.getByRole('tab', { name: 'Your photo' })).toBeVisible();
  await nav.getByRole('tab', { name: 'Start' }).click();
  await expect(page.getByRole('button', { name: 'See samples' })).toBeVisible();
  await expectNoHorizontalOverflow(page);
});
