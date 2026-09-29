import { expect, expectNoHorizontalOverflow, test, ui } from './fixtures';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

test('shows the start page as static content', async ({ page }) => {
  await expect(page).toHaveTitle(/Toollyst Photo/);
  await expect(
    page.getByRole('heading', {
      level: 1,
      name: 'Photo tools that run in your browser',
    }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Choose photo' }),
  ).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Start' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expectNoHorizontalOverflow(page);
});

test('the start page HTML is prerendered for search engines', async ({
  request,
}) => {
  const html = await (await request.get('/')).text();
  expect(html).toContain('Photo tools that run in your browser');
  expect(html).toContain('Are my photos uploaded?');
});

test('every empty window centers its empty state', async ({ page }) => {
  const { photosPanel, stepsPanel, toolsPanel, settingsPanel } = ui(page);
  for (const [panel, title] of [
    [photosPanel, 'No photos yet'],
    [stepsPanel, 'No photo selected'],
    [toolsPanel, 'Tools are on the way'],
    [settingsPanel, 'Nothing selected'],
  ] as const) {
    const empty = panel.locator('[data-slot="empty"]');
    await expect(empty.getByText(title)).toBeVisible();
    const box = await empty.boundingBox();
    const panelBox = await panel.boundingBox();
    const content = await empty
      .locator('[data-slot="empty-header"]')
      .boundingBox();
    if (!box || !panelBox || !content) throw new Error('missing box');
    // The empty state fills the body below the header…
    expect(panelBox.y + panelBox.height - (box.y + box.height)).toBeLessThan(
      12,
    );
    // …and its content sits in the middle of it.
    const middle = box.y + box.height / 2;
    const contentMiddle = content.y + content.height / 2;
    expect(Math.abs(middle - contentMiddle)).toBeLessThan(40);
  }
});

test('FAQ answers open and close', async ({ page }) => {
  const question = page.getByText('Are my photos uploaded?');
  const answer = page.getByText(
    'Everything runs in your browser, so photos never leave your device.',
  );
  await expect(answer).toBeHidden();
  await question.click();
  await expect(answer).toBeVisible();
  await question.click();
  await expect(answer).toBeHidden();
});
