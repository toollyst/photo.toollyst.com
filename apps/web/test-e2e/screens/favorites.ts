import type { Locator, Page } from '@playwright/test';
import { start } from '../engine/agent';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  test,
  wrappedLabels,
} from '../fixtures';
import { retouched } from '../retouch/retouch';
import { blank } from '../selection/area-draw';
import { openGroup } from './column';

/*
 * The values a person uses most, starred and kept together over the others
 * (docs/build/items/S-95.md), by a mouse and by a finger.
 */

/** What says it in the language it is seen in. */
export type Words = {
  more: string;
  pick: string;
  done: string;
  favorites: string;
  exposure: string;
  effects: string;
};
export const ENGLISH: Words = {
  more: 'More',
  pick: 'Pick favorite values',
  done: 'Done',
  favorites: 'Favorites',
  exposure: 'Exposure',
  effects: 'Effects',
};

const exposureOf = async (page: Page) =>
  (await retouched(page)).find(({ kind }) => kind === 'adjust')?.values
    .exposure ?? 0;

export function favoritesKept(
  name: string,
  {
    words,
    path = '/',
    press,
    role,
    open,
  }: {
    words: Words;
    path?: string;
    press: (on: Locator) => Promise<void>;
    /** What a line of the photo's ⋯ is. */
    role: 'menuitem' | 'button';
    /** Brings the values in sight, and says where they are. */
    open: (page: Page) => Promise<Locator>;
  },
) {
  test(name, async ({ page }) => {
    await start(page, path);
    await blank(page, 600, 400);
    let values = await open(page);
    const group = () =>
      values.getByRole('region', { name: words.favorites, exact: true });
    const stars = () => values.locator('[data-star]');
    await expect(group()).toHaveCount(0);
    await expect(stars()).toHaveCount(0);

    await press(page.getByRole('button', { name: words.more }).last());
    await press(page.getByRole(role, { name: words.pick }));
    values = await open(page);
    await expect(values.locator('[data-picking-favorites]')).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await expectNoCutText(page);
    expect(await wrappedLabels(page)).toEqual([]);

    await press(values.locator('[data-star="adjust.exposure"]'));
    // A group that was folded, its values starred as any.
    await openGroup(page, words.effects);
    await press(values.locator('[data-star="presence.clarity"]').last());
    await press(
      values
        .locator('[data-picking-favorites]')
        .getByRole('button', { name: words.done }),
    );
    await expect(stars()).toHaveCount(0);
    await expect(group().getByRole('spinbutton')).toHaveCount(2);
    await expectNoHorizontalOverflow(page);
    await expectNoCutText(page);
    expect(await wrappedLabels(page)).toEqual([]);

    // Set there, it is set in its own place too, once.
    const field = group().getByRole('spinbutton', { name: words.exposure });
    await field.fill('30');
    await field.press('Enter');
    await expect.poll(() => exposureOf(page)).toBe(30);
    await expect(
      values.getByRole('spinbutton', { name: words.exposure, exact: true }),
    ).toHaveCount(2);
    for (const each of await values
      .getByRole('spinbutton', { name: words.exposure, exact: true })
      .all()) {
      await expect(each).toHaveValue(/^\+?30$/);
    }

    // Opened again, they are there.
    await page.reload();
    await blank(page, 600, 400);
    values = await open(page);
    await expect(group().getByRole('spinbutton')).toHaveCount(2);
  });
}
