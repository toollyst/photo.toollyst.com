import type { Page } from '@playwright/test';

import { ui } from '../fixtures';
import { openThings } from './find';

/*
 * A hand that finds things by their name (docs/build/items/A-05.md), for
 * the desktop, tablet and phone tests: a photo of a red person in a green
 * shirt, a blue ball and a red box (`things.ts`).
 */

export const openNamed = (
  page: Page,
  options: Parameters<typeof openThings>[1] = {},
) =>
  openThings(page, {
    items: ['names', 'objects', 'people', 'depth'],
    faces: [],
    ...options,
  });

/** The field the words are typed in. */
export const wordsField = (page: Page) =>
  ui(page).column.getByRole('textbox', { name: 'What to select, in words' });

/** Opens the words, once a tool of the selection is in hand. */
export async function openWords(page: Page) {
  if (await wordsField(page).isVisible()) return;
  await ui(page).column.locator('[data-words]').click();
}

export async function ask(page: Page, words: string) {
  await openWords(page);
  const field = wordsField(page);
  await field.fill(words);
  await field.press('Enter');
}

/** The number of each thing found, in the column. */
export const thingChips = (page: Page) =>
  ui(page).column.getByRole('group', { name: /^Things found/ });

export const chip = (page: Page, number: number) =>
  thingChips(page).getByRole('button', { name: `Thing ${number}` });

/** And on the photo. */
export const badge = (page: Page, number: number) =>
  page
    .locator('[data-named-over]')
    .getByRole('button', { name: `Thing ${number}` });
