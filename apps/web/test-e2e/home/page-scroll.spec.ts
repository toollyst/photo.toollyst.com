import type { Page } from '@playwright/test';

import { addText, expect, openWithPicker, photo, test, ui } from '../fixtures';

/** The studio fills the window; only Home's own area scrolls, never the page. */
const pageOverflow = (page: Page) =>
  page.evaluate(() => {
    const root = document.documentElement;
    return {
      down: root.scrollHeight - root.clientHeight,
      across: root.scrollWidth - root.clientWidth,
    };
  });

test('Home scrolls inside itself, never the page', async ({ page }) => {
  // The site's home, its text under Home's cards (test builds).
  await page.goto('/');
  expect(await pageOverflow(page)).toEqual({ down: 0, across: 0 });
  // Down to the page's own text at the bottom.
  const faq = page.getByRole('heading', { name: 'Before you download' });
  await faq.scrollIntoViewIfNeeded();
  await expect(faq).toBeInViewport();
  expect(await pageOverflow(page)).toEqual({ down: 0, across: 0 });
});

test('the editor and its sheets never make the page scroll', async ({
  page,
}) => {
  await page.goto('/');
  await openWithPicker(page, [photo('one.png', 640, 400)]);
  expect(await pageOverflow(page)).toEqual({ down: 0, across: 0 });
  await page.keyboard.press('+');
  await expect(page.getByRole('dialog', { name: 'Add' })).toBeVisible();
  expect(await pageOverflow(page), 'Add').toEqual({ down: 0, across: 0 });
  await page.keyboard.press('Escape');
  await page.keyboard.press('c');
  await expect(ui(page).selectionBar).toHaveAttribute('data-bar', 'crop');
  expect(await pageOverflow(page), 'Crop').toEqual({ down: 0, across: 0 });
  await page.keyboard.press('Escape');
  // A long stack of layers scrolls inside itself.
  for (let n = 0; n < 12; n++) {
    await addText(page, { another: n > 0 });
  }
  // Only the rows near the screen are there; each says how many there are.
  await expect(ui(page).layerRows.first()).toHaveAttribute(
    'aria-setsize',
    '13',
  );
  expect(await pageOverflow(page)).toEqual({ down: 0, across: 0 });
});
