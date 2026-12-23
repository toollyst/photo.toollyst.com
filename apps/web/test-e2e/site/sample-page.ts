import type { Locator, Page } from '@playwright/test';

import { expect } from '../fixtures';

/** A sample page's steps: the picture that stays, its controls, every card. */
export const stepsOf = (page: Page) =>
  page.getByRole('region', {
    name: /^(Step by step\. Each one a layer\.|한 단계씩\. 단계마다 레이어\.)$/,
  });

/** The step the picture shows, by its tag ("Step 09 / 12", "단계 09 / 12"). */
export const tagOf = (page: Page) =>
  stepsOf(page).getByText(/^(Step|단계) \d+ \/ \d+$/);

/** The band of the picture and its controls, by the picture's tag. */
export const bandOf = (page: Page) =>
  stepsOf(page).locator('div.sticky').first();

/** How many lines a one-line label's words take (its icon aside). */
export const linesOf = (label: Locator) =>
  label.evaluate((element) => {
    const tops = new Set<number>();
    const walk = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    for (let node = walk.nextNode(); node; node = walk.nextNode()) {
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const rect of range.getClientRects())
        if (rect.width > 0) tops.add(Math.round(rect.top));
    }
    return tops.size;
  });

/**
 * Puts the card after card `at` just under the band, focuses it, then goes
 * back one with the keys, as a person reading down and back would: the card
 * reached is right above, where the band covers it unless it scrolls clear.
 * Gives where that card's top ended up under the band's foot.
 */
export async function focusBackUnder(page: Page, at: number) {
  // Until the page's script has taken over the steps, no card moves clear.
  await expect(stepsOf(page).locator('ol[data-ready]')).toBeAttached();
  const cards = stepsOf(page).getByRole('listitem').getByRole('button');
  const below = cards.nth(at + 1);
  await below.scrollIntoViewIfNeeded();
  const band = await bandOf(page).boundingBox();
  if (!band) throw new Error('no band');
  const foot = band.y + band.height;
  await below.evaluate(
    (card, foot) =>
      window.scrollBy(0, card.getBoundingClientRect().top - foot - 4),
    foot,
  );
  await below.focus();
  await page.keyboard.press('Shift+Tab');
  const card = cards.nth(at);
  await expect(card).toBeFocused();
  // It moves clear in the frame after it is reached.
  await page.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      ),
  );
  const box = await card.boundingBox();
  const after = await bandOf(page).boundingBox();
  if (!box || !after) throw new Error('no card or band');
  return box.y - (after.y + after.height);
}
