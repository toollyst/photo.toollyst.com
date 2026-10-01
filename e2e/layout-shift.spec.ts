import {
  expect,
  LONG_NAME,
  layoutChanges,
  measureLayout,
  openWithPicker,
  pasteFiles,
  photo,
  settle,
  test,
  ui,
} from './fixtures';

/*
 * Nothing may jump: hovering, selecting or adding things must not change the
 * size or place of anything already on screen.
 */

/** Rows, tabs and windows: the things whose size a user would see change. */
const ITEMS = 'li, [role="tab"], section[aria-label], header, footer, button';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

async function workspace(page: import('@playwright/test').Page) {
  const { toolsPanel, stepsPanel } = ui(page);
  await openWithPicker(page, [photo(LONG_NAME), photo('second.png')]);
  await page.getByRole('tab', { name: 'second.png' }).click();
  await toolsPanel.getByRole('button', { name: 'Resize Image' }).click();
  await toolsPanel.getByRole('button', { name: 'Blur Image' }).click();
  // A preset row, expanded, so group rows and their inner steps are covered.
  await toolsPanel.getByRole('tab', { name: /^Recipes/ }).click();
  await toolsPanel.getByRole('button', { name: /^Travel Pop/ }).click();
  await stepsPanel
    .getByRole('button', { name: 'Show the layers in Travel Pop' })
    .click();
  await toolsPanel.getByRole('tab', { name: /^Tools/ }).click();
  // The recipe's row and its layers, the blur, and the photo.
  await expect(stepsPanel.getByRole('listitem').first()).toContainText(
    'Travel Pop',
  );
  await expect(stepsPanel.getByRole('listitem').last()).toContainText(
    'Background',
  );
  // Done calculating, so the status bar holds still while things are hovered.
  await expect(ui(page).canvas.locator('[aria-busy="true"]')).toHaveCount(0, {
    timeout: 20_000,
  });
  await settle(page);
}

test('hovering anything moves or resizes nothing', async ({ page }) => {
  // Hovers every control one by one, so it grows with the tool list.
  test.setTimeout(240_000);
  await workspace(page);
  const targets = page.locator(
    'header button:not([disabled]), footer button:not([disabled]), [role="tab"], section[aria-label] li, section[aria-label] button:not([disabled])',
  );
  const count = await targets.count();
  expect(count).toBeGreaterThan(20);
  const problems: string[] = [];
  for (let i = 0; i < count; i++) {
    const target = targets.nth(i);
    await page.mouse.move(0, 0);
    await settle(page);
    // Row actions only show while their row is hovered; the row covers them.
    if (!(await target.isVisible())) continue;
    await target.scrollIntoViewIfNeeded();
    await settle(page);
    const before = await measureLayout(page);
    await target.hover();
    await settle(page);
    const after = await measureLayout(page);
    const changes = layoutChanges(before, after);
    if (changes.length) {
      const name =
        (await target.getAttribute('aria-label')) ??
        (await target.innerText()).slice(0, 30);
      problems.push(`hover ${name}: ${changes.slice(0, 3).join(' | ')}`);
    }
  }
  expect(problems).toEqual([]);
});

test('selecting tabs, photos and layers keeps every item the same size', async ({
  page,
}) => {
  const { photoRows, stepsPanel, tabs } = ui(page);
  await workspace(page);
  const clicks = [
    () => tabs.nth(2).click(),
    () => tabs.nth(0).click(),
    () => tabs.nth(1).click(),
    () => photoRows.nth(1).getByRole('button').first().click(),
    () => stepsPanel.getByRole('button', { name: /^Background/ }).click(),
    () => stepsPanel.getByRole('button', { name: /^Blur Image/ }).click(),
    () => stepsPanel.getByRole('button', { name: /^Output/ }).click(),
  ];
  const problems: string[] = [];
  for (const [i, click] of clicks.entries()) {
    const before = await measureLayout(page, ITEMS);
    await click();
    await page.mouse.move(0, 0);
    await settle(page);
    const changes = layoutChanges(
      before,
      await measureLayout(page, ITEMS),
      true,
    );
    if (changes.length)
      problems.push(`click ${i}: ${changes.slice(0, 3).join(' | ')}`);
  }
  expect(problems).toEqual([]);
});

test('adding photos and layers keeps the items already there the same size', async ({
  page,
}) => {
  const { toolsPanel, photoRows } = ui(page);
  await workspace(page);
  const problems: string[] = [];
  const check = async (what: string, act: () => Promise<void>) => {
    await page.mouse.move(0, 0);
    await settle(page);
    const before = await measureLayout(page, ITEMS);
    await act();
    await page.mouse.move(0, 0);
    await settle(page);
    const changes = layoutChanges(
      before,
      await measureLayout(page, ITEMS),
      true,
    );
    if (changes.length)
      problems.push(`${what}: ${changes.slice(0, 3).join(' | ')}`);
  };
  // Enough steps and photos to make the lists scroll.
  for (const tool of [
    'Sharpen Image',
    'Add Film Grain',
    'Add Vignette',
    'Invert Colors',
    'Pixelate Image',
  ]) {
    await check(`add ${tool}`, () =>
      toolsPanel.getByRole('button', { name: tool }).click(),
    );
  }
  for (let n = 3; n <= 9; n++) {
    await check(`add photo ${n}`, async () => {
      await pasteFiles(page, [photo(`photo-${n}.png`)]);
      await expect(photoRows).toHaveCount(n);
    });
  }
  expect(problems).toEqual([]);
});
