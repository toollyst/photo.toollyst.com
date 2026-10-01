import { expect, expectNoCutText, test } from './fixtures';

test.use({ firstVisit: true });

const COMPACT_TOUR = [
  { title: 'Open a photo', target: '[data-tour="open-photo"]' },
  { title: 'Or start from a sample', target: '[data-tour="samples"]' },
  { title: 'Pick a tool', target: '[data-tour="nav-tools"]' },
  { title: 'Fine-tune in Properties', target: '[data-tour="nav-settings"]' },
  { title: 'Photos and layers', target: '[data-tour="nav-photos"]' },
  { title: 'Find anything', target: '[data-tour="search"]:visible' },
];

test('on phones the first-visit tour points at the bottom tabs', async ({
  page,
}) => {
  await page.goto('/');
  for (const [index, { title, target }] of COMPACT_TOUR.entries()) {
    const current = page.getByRole('dialog', { name: title, exact: true });
    await expect(current).toBeVisible();
    await expect(current).toBeInViewport({ ratio: 1 });
    await expect(current).toContainText(
      `${index + 1} of ${COMPACT_TOUR.length}`,
    );
    await expect(page.locator(target)).toHaveClass(/driver-active-element/);
    await expectNoCutText(page, `on "${title}"`);
    await current
      .getByRole('button', {
        name: index === COMPACT_TOUR.length - 1 ? 'Done' : 'Next',
      })
      .click();
  }
  await expect(page.locator('.driver-popover')).toHaveCount(0);
});
