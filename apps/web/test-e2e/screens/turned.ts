import type { Page } from '@playwright/test';

import { expect, settle, ui } from '../fixtures';

/** Turns the view (not the photo) by its key and the bar over the photo; mirrored first when asked. */
export async function turnView(page: Page, turn: number, mirrored = false) {
  const bar = page.locator('[data-turn-bar]');
  await page.locator('body').press('Shift+H');
  await expect(bar).toBeVisible();
  const mirror = bar.getByRole('button', { name: 'Mirror the view' });
  if ((await mirror.getAttribute('aria-pressed')) !== `${mirrored}`) {
    await mirror.click();
  }
  const field = bar.getByRole('textbox');
  await field.fill(`${turn}`);
  await field.press('Enter');
  // Out of the field, and the tool down again.
  await field.evaluate((each) => (each as HTMLElement).blur());
  await page.keyboard.press('v');
  await settle(page);
}

/** Places on the photo, 0–1 across and down it, on the screen, however the view is turned. */
export const seenAt = (page: Page, places: readonly (readonly number[])[]) =>
  ui(page).stage.evaluate((photo, all) => {
    const { left, top, width, height } = photo.getBoundingClientRect();
    const box = photo.closest('[data-stage-now]') as HTMLElement;
    const turned = new DOMMatrix(getComputedStyle(box).transform);
    const size = getComputedStyle(photo);
    return all.map(([x = 0, y = 0]) => {
      const at = new DOMPoint(
        (x - 0.5) * Number.parseFloat(size.width),
        (y - 0.5) * Number.parseFloat(size.height),
      );
      const { a, b, c, d } = turned;
      return {
        x: left + width / 2 + a * at.x + c * at.y,
        y: top + height / 2 + b * at.x + d * at.y,
      };
    });
  }, places);

/** Drags through places on the photo, as a hand does. */
export async function dragThrough(
  page: Page,
  places: readonly (readonly number[])[],
  modifiers: readonly ('Shift' | 'Alt')[] = [],
) {
  const [first, ...rest] = await seenAt(page, places);
  await page.mouse.move(first.x, first.y);
  for (const key of modifiers) await page.keyboard.down(key);
  await page.mouse.down();
  for (const { x, y } of rest) await page.mouse.move(x, y, { steps: 5 });
  await page.mouse.up();
  for (const key of modifiers) await page.keyboard.up(key);
}
