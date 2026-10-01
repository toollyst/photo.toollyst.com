import { expect, test, ui } from './fixtures';

const width = (locator: import('@playwright/test').Locator) =>
  locator.evaluate((el) => Math.round(el.getBoundingClientRect().width));

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

test('the side columns toggle from the title bar and with shortcuts', async ({
  page,
}) => {
  const { photosPanel, stepsPanel, toolsPanel, settingsPanel } = ui(page);
  await page.getByRole('button', { name: 'Hide photos and layers' }).click();
  await expect(photosPanel).toBeHidden();
  await expect(stepsPanel).toBeHidden();
  await page.getByRole('button', { name: 'Show photos and layers' }).click();
  await expect(photosPanel).toBeVisible();

  await page.keyboard.press('ControlOrMeta+Alt+b');
  await expect(toolsPanel).toBeHidden();
  await expect(settingsPanel).toBeHidden();
  await page.keyboard.press('ControlOrMeta+Alt+b');
  await expect(toolsPanel).toBeVisible();

  await page.keyboard.press('ControlOrMeta+b');
  await expect(photosPanel).toBeHidden();
  await page.keyboard.press('ControlOrMeta+b');
  await expect(photosPanel).toBeVisible();
});

test('a single window can be hidden and its neighbour fills the column', async ({
  page,
}) => {
  const { toolsPanel, settingsPanel } = ui(page);
  await page.getByRole('button', { name: 'Customize layout' }).click();
  await page.getByRole('menuitemcheckbox', { name: /Tools/ }).click();
  await page.keyboard.press('Escape');
  await expect(toolsPanel).toBeHidden();
  await expect(settingsPanel).toBeVisible();
  const column = await settingsPanel.evaluate(
    (el) => el.parentElement?.getBoundingClientRect().height ?? 0,
  );
  const box = await settingsPanel.boundingBox();
  expect(Math.abs((box?.height ?? 0) - column)).toBeLessThan(2);

  await page.keyboard.press('ControlOrMeta+Shift+Digit3');
  await expect(toolsPanel).toBeVisible();
});

test('reset layout brings every window back', async ({ page }) => {
  const { photosPanel, settingsPanel } = ui(page);
  await page.keyboard.press('ControlOrMeta+Shift+Digit1');
  await page.keyboard.press('ControlOrMeta+Shift+Digit4');
  await expect(photosPanel).toBeHidden();
  await expect(settingsPanel).toBeHidden();
  await page.getByRole('button', { name: 'Customize layout' }).click();
  await page.getByRole('menuitem', { name: 'Reset layout' }).click();
  await expect(photosPanel).toBeVisible();
  await expect(settingsPanel).toBeVisible();
});

test('columns resize from the keyboard within limits', async ({ page }) => {
  const right = page.locator('.ws-right');
  const splitter = page.getByRole('separator', {
    name: 'Resize the right column',
  });
  const before = await width(right);
  await splitter.focus();
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  expect(await width(right)).toBe(before + 48);
  for (let i = 0; i < 20; i++) await page.keyboard.press('ArrowLeft');
  expect(await width(right)).toBe(480);
});

test('a reload shows the saved layout from the first paint, with no jump', async ({
  page,
}) => {
  const right = page.locator('.ws-right');
  const splitter = page.getByRole('separator', {
    name: 'Resize the right column',
  });
  await splitter.focus();
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ControlOrMeta+Shift+Digit2'); // hide Steps
  const saved = await width(right);
  expect(saved).toBe(348);

  // Record the right column's width the moment it is parsed, before any script.
  await page.addInitScript(() => {
    const record = () => {
      const column = document.querySelector('.ws-right');
      const steps = document.querySelector('.ws-steps');
      if (!column || !steps) return false;
      (window as unknown as { firstPaint: object }).firstPaint = {
        width: Math.round(column.getBoundingClientRect().width),
        stepsHidden: getComputedStyle(steps).display === 'none',
      };
      return true;
    };
    const observer = new MutationObserver(() => {
      if (record()) observer.disconnect();
    });
    observer.observe(document, { childList: true, subtree: true });
  });
  await page.reload();
  const first = await page.evaluate(
    () => (window as unknown as { firstPaint: unknown }).firstPaint,
  );
  expect(first).toEqual({ width: saved, stepsHidden: true });
  await expect(ui(page).stepsPanel).toBeHidden();
  expect(await width(right)).toBe(saved);
});
