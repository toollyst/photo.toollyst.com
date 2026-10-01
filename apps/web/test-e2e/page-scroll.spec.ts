import { expect, openWithPicker, photo, test, ui } from './fixtures';

/** The workspace fills the window; only its windows scroll, never the page. */
const pageOverflow = (page: import('@playwright/test').Page) =>
  page.evaluate(() => {
    const root = document.documentElement;
    return {
      down: root.scrollHeight - root.clientHeight,
      across: root.scrollWidth - root.clientWidth,
    };
  });

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

test('long lists never make the page itself scroll', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'phones show the Tools window on its own tab');
  const { toolsPanel } = ui(page);
  await openWithPicker(page, [photo('one.png')]);
  for (const name of [/^Recipes/, /^Elements/, /^Tools/]) {
    await toolsPanel.getByRole('tab', { name }).click();
    await expect(toolsPanel.getByRole('tab', { name })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(await pageOverflow(page), String(name)).toEqual({
      down: 0,
      across: 0,
    });
  }
});
