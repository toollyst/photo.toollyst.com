import type { Page } from '@playwright/test';

import {
  expect,
  openWithPicker,
  outputSettings,
  photo,
  test,
  ui,
} from './fixtures';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

const starredSection = (page: Page) =>
  ui(page).toolsPanel.getByRole('region', { name: 'Starred', exact: true });

/** A tool's row in its category; a pinned copy, when shown, comes first. */
const toolRow = (page: Page, name: string) =>
  ui(page)
    .toolsPanel.getByRole('listitem')
    .filter({ has: page.getByRole('button', { name, exact: true }) })
    .last();

test('a starred tool is pinned to the top and stays in its category', async ({
  page,
}) => {
  const { toolsPanel } = ui(page);
  await expect(starredSection(page)).toBeHidden();

  const row = toolRow(page, 'Resize Image');
  await row.hover();
  await row.getByRole('button', { name: 'Star Resize Image' }).click();

  const starred = starredSection(page);
  await expect(starred).toBeVisible();
  await expect(starred.getByRole('listitem')).toHaveCount(1);
  await expect(starred).toContainText('Resize Image');
  // Still in its category, with a filled star that stays in view.
  await page.mouse.move(0, 0);
  await expect(
    row.getByRole('button', { name: 'Unstar Resize Image' }),
  ).toHaveAttribute('aria-pressed', 'true');
  await expect(
    row.getByRole('button', { name: 'Unstar Resize Image' }),
  ).toBeVisible();

  // The pinned row adds the tool like any other.
  await openWithPicker(page, [photo()]);
  await starred
    .getByRole('button', { name: 'Resize Image', exact: true })
    .click();
  await expect(await outputSettings(page)).toContainText('Resize Image');

  // Unstarring from the pinned row empties the section.
  await starred.getByRole('button', { name: 'Unstar Resize Image' }).click();
  await expect(starred).toBeHidden();
  // Only the category row is left; its button now counts the step (×1).
  await expect(
    toolsPanel.getByRole('button', { name: /^Resize Image/ }),
  ).toHaveCount(1);
});

test('starred tools keep panel order and show from the first paint after a reload', async ({
  page,
}) => {
  for (const name of ['Blur Image', 'Resize Image']) {
    const row = toolRow(page, name);
    await row.hover();
    await row.getByRole('button', { name: `Star ${name}` }).click();
  }
  // Panel order, not the order they were starred in.
  const pinned = await starredSection(page)
    .getByRole('listitem')
    .allInnerTexts();
  expect(pinned.map((text) => text.trim())).toEqual([
    'Resize Image',
    'Blur Image',
  ]);

  // Samples the pinned rows on every frame while the page loads.
  await page.addInitScript(() => {
    const frames: string[] = [];
    (window as unknown as { __frames: string[] }).__frames = frames;
    requestAnimationFrame(function tick(time) {
      const section = document.querySelector('section[aria-label="Starred"]');
      if (section)
        frames.push(
          [...section.querySelectorAll('li')]
            .filter((li) => li.getClientRects().length > 0)
            .map((li) => li.innerText.trim())
            .join(' | '),
        );
      if (time < 4000) requestAnimationFrame(tick);
    });
  });
  await page.reload();
  await expect(starredSection(page)).toBeVisible();
  await page.waitForTimeout(1500);
  const frames = await page.evaluate(
    () => (window as unknown as { __frames: string[] }).__frames,
  );
  expect(frames.length).toBeGreaterThan(0);
  expect(new Set(frames)).toEqual(new Set(['Resize Image | Blur Image']));
});

test('a starred preset moves to the top of the list and stays there', async ({
  page,
}) => {
  const { toolsPanel } = ui(page);
  await toolsPanel.getByRole('tab', { name: /^Recipes/ }).click();
  const list = toolsPanel.getByRole('region', { name: 'Recipes' });
  const rows = list.getByRole('listitem');
  await expect(rows.first()).not.toContainText('Email Friendly');

  const row = rows.filter({ hasText: 'Email Friendly' });
  await row.hover();
  await row.getByRole('button', { name: 'Star Email Friendly' }).click();
  await expect(rows.first()).toContainText('Email Friendly');
  await expect(
    rows.first().getByRole('button', { name: 'Unstar Email Friendly' }),
  ).toHaveAttribute('aria-pressed', 'true');

  await page.reload();
  await toolsPanel.getByRole('tab', { name: /^Recipes/ }).click();
  await expect(rows.first()).toContainText('Email Friendly');

  await rows
    .first()
    .getByRole('button', { name: 'Unstar Email Friendly' })
    .click();
  await expect(rows.first()).not.toContainText('Email Friendly');
});
