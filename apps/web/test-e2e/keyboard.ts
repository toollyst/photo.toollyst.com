import type { Locator, Page } from '@playwright/test';

import { expect, ui } from './fixtures';

/** Goes by Tab until `target` has the focus: a person's way there without a mouse. */
export async function tabTo(page: Page, target: Locator, most = 100) {
  for (let i = 0; i < most; i++) {
    if (
      await target
        .evaluate((each) => each === document.activeElement, undefined, {
          timeout: 1000,
        })
        .catch(() => false)
    ) {
      return;
    }
    await page.keyboard.press('Tab');
  }
  await expect(target).toBeFocused();
}

/** Fails showing what is pressed or set in the editor and says no name: a slider may have its group's. */
export async function expectAllNamed(page: Page, where: string) {
  const { editor } = ui(page);
  const written = (all: Element[]) =>
    all.map((each) => each.outerHTML.slice(0, 120));
  for (const role of ['button', 'spinbutton', 'textbox'] as const) {
    // Read again until so: what a key put down is still on its way out.
    const unnamed = editor.getByRole(role, { name: /^$/ });
    await expect
      .poll(() => unnamed.evaluateAll(written), {
        message: `${where}: ${role}`,
      })
      .toEqual([]);
  }
  const sliders = editor
    .getByRole('slider', { name: /^$/ })
    .and(
      page.locator(
        ':not([role="group"]:is([aria-label], [aria-labelledby]) *)',
      ),
    );
  await expect
    .poll(() => sliders.evaluateAll(written), { message: `${where}: sliders` })
    .toEqual([]);
}
