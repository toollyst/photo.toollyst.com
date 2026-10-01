import type { Page } from '@playwright/test';

import {
  expect,
  expectNoCutText,
  openWithPicker,
  pasteFiles,
  photo,
  test,
  ui,
} from './fixtures';

const popover = (page: Page) => page.locator('.driver-popover');
const step = (page: Page, title: string) =>
  page.getByRole('dialog', { name: title, exact: true });

/** The tour waits a moment after load before it starts by itself. */
const pastAutoStart = (page: Page) => page.waitForTimeout(1500);

const DESKTOP_TOUR = [
  { title: 'Open a photo', target: '[data-tour="open-photo"]' },
  { title: 'Or start from a sample', target: '[data-tour="samples"]' },
  { title: 'Pick a tool', target: '.ws-tools' },
  { title: 'Stack your layers', target: '.ws-steps' },
  { title: 'Fine-tune a layer', target: '.ws-settings' },
  { title: 'Work on several photos', target: '.ws-photos' },
  { title: 'Find anything', target: '[data-tour="search"]:visible' },
];

async function walk(page: Page, tour: typeof DESKTOP_TOUR) {
  for (const [index, { title, target }] of tour.entries()) {
    const current = step(page, title);
    await expect(current).toBeVisible();
    await expect(current).toContainText(`${index + 1} of ${tour.length}`);
    await expect(page.locator(target)).toHaveClass(/driver-active-element/);
    await expectNoCutText(page, `on "${title}"`);
    await current
      .getByRole('button', {
        name: index === tour.length - 1 ? 'Done' : 'Next',
      })
      .click();
  }
  await expect(popover(page)).toHaveCount(0);
}

test.describe('first visit', () => {
  test.use({ firstVisit: true });

  test('the tour starts by itself on Start, points at every window, and shows only once', async ({
    page,
  }) => {
    await page.goto('/');
    await walk(page, DESKTOP_TOUR);

    await page.reload();
    await pastAutoStart(page);
    await expect(popover(page)).toHaveCount(0);
  });

  test('closing the tour early still counts as seen', async ({ page }) => {
    await page.goto('/');
    await expect(step(page, 'Open a photo')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(popover(page)).toHaveCount(0);

    await page.reload();
    await pastAutoStart(page);
    await expect(popover(page)).toHaveCount(0);
  });

  test('a tool page never starts the tour, so search visitors get straight to work', async ({
    page,
  }) => {
    await page.goto('/tools/resize-image');
    await pastAutoStart(page);
    await expect(popover(page)).toHaveCount(0);

    // Still unseen: Start shows it later.
    await page.goto('/');
    await expect(step(page, 'Open a photo')).toBeVisible();
  });

  test('opening a photo closes the tour', async ({ page }) => {
    await page.goto('/');
    await expect(step(page, 'Open a photo')).toBeVisible();
    await pasteFiles(page, [photo('pasted.png')]);
    await expect(popover(page)).toHaveCount(0);
    await expect(ui(page).tabs.filter({ hasText: 'pasted.png' })).toBeVisible();
  });
});

test('Take the tour on Start replays it', async ({ page }) => {
  await page.goto('/');
  await pastAutoStart(page);
  await expect(popover(page)).toHaveCount(0);

  await page.getByRole('button', { name: 'Take the tour' }).click();
  await walk(page, DESKTOP_TOUR);
});

test('the command palette replays the tour, skipping what is not on screen', async ({
  page,
}) => {
  await page.goto('/');
  await openWithPicker(page, [photo()]);
  await expect(ui(page).tabs.filter({ hasText: 'photo.png' })).toBeVisible();

  // Hide Settings: the tour leaves it out, along with Start's drop zone and samples.
  await page.keyboard.press('ControlOrMeta+k');
  await page.getByRole('option', { name: 'Hide Properties' }).click();
  await expect(ui(page).settingsPanel).toBeHidden();

  await page.keyboard.press('ControlOrMeta+k');
  await page.getByPlaceholder('Search tools and commands').fill('tour');
  await page.getByRole('option', { name: 'Take the tour' }).click();
  await walk(
    page,
    DESKTOP_TOUR.filter(
      ({ title }) =>
        ![
          'Open a photo',
          'Or start from a sample',
          'Fine-tune a layer',
        ].includes(title),
    ),
  );
});
