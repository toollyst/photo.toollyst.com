import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  test,
} from '../fixtures';

/*
 * Every sample on one page (the design canvas, 940): one big to replay,
 * the kinds to show and a card for each, leading to its replay.
 */

test('the samples page shows every sample, one big to replay', async ({
  page,
}) => {
  await page.goto('/samples');
  await expect(page).toHaveTitle(/^Samples made by AI · Toollyst Photo$/);
  await expect(
    page.getByRole('heading', { level: 1, name: /^Samples/ }),
  ).toBeVisible();
  // One card for each sample, each to its replay.
  const cards = page
    .getByRole('region', { name: '23 samples' })
    .getByRole('link');
  await expect(cards).toHaveCount(23);
  await expect(cards.filter({ hasText: 'A 3D esports logo' })).toHaveAttribute(
    'href',
    '/samples/volt-3d',
  );
  // The same big one in the HTML and after, to replay.
  await expect(page.getByRole('link', { name: 'Replay' })).toHaveAttribute(
    'href',
    '/samples/eiffel-crowd',
  );
  await expect(
    page.getByRole('button', { name: 'Coming soon for Mac and Windows' }),
  ).toBeDisabled();
  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page);
});

test('the kinds narrow the samples, and All brings them back', async ({
  page,
}) => {
  await page.goto('/samples');
  const kinds = page
    .getByRole('group', { name: 'Show' })
    .filter({ visible: true });
  const design = kinds.getByRole('button', { name: /^Design/ });
  await design.click();
  await expect(design).toHaveAttribute('aria-pressed', 'true');
  await expect(
    page.getByRole('region', { name: '12 samples' }).getByRole('link'),
  ).toHaveCount(12);
  await expect(
    page.getByRole('link', { name: /^A listing photo at dusk/ }),
  ).toHaveCount(0);
  await kinds.getByRole('button', { name: /^All/ }).click();
  await expect(
    page.getByRole('region', { name: '23 samples' }).getByRole('link'),
  ).toHaveCount(23);
});

test('Surprise me shows another sample big, to replay', async ({ page }) => {
  await page.goto('/samples');
  const replay = page.getByRole('link', { name: 'Replay' });
  await page
    .getByRole('button', { name: 'Surprise me' })
    .filter({ visible: true })
    .click();
  await expect(replay).not.toHaveAttribute('href', '/samples/eiffel-crowd');
  await replay.click();
  await expect(
    page.getByRole('heading', { level: 1, name: /, made by AI$/ }),
  ).toBeVisible();
});

test('a card leads to its sample’s replay', async ({ page }) => {
  await page.goto('/samples');
  await page.getByRole('link', { name: /^A 3D esports logo/ }).click();
  await expect(page).toHaveURL(/\/samples\/volt-3d$/);
});

test('the Korean samples page is Korean', async ({ page }) => {
  await page.goto('/ko/samples');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ko');
  await expect(
    page.getByRole('heading', { level: 1, name: /^샘플/ }),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: '다시 보기' })).toHaveAttribute(
    'href',
    '/ko/samples/eiffel-crowd',
  );
  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page);
});
