import type { Locator, Page } from '@playwright/test';
import { colorsAt, openImage, start } from '../engine/agent';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  type photo,
  settle,
  solidPhoto,
  test,
  wrappedLabels,
} from '../fixtures';
import { undos } from '../masks/mask';
import { retouched } from '../retouch/retouch';
import { openValues } from '../screens/column';

/*
 * The numbers of a photo's file taken for another space's, for one that
 * opened with its colors off (docs/build/items/S-95.md).
 */

export type Words = { more: string; open: string };

/** The numbers in the file, said by no profile. */
export const NUMBERS: [number, number, number] = [190, 100, 60];
export const FILE = solidPhoto('dull.png', 320, 200, NUMBERS);

export const drawnColor = async (page: Page) =>
  (await colorsAt(page, [[0.5, 0.5]]))[0];

export function profileAssigned(
  name: string,
  {
    words,
    path = '/',
    press,
    role,
  }: {
    words: Words;
    path?: string;
    press: (on: Locator) => Promise<void>;
    role: 'menuitem' | 'button';
  },
) {
  test(name, async ({ page }) => {
    await start(page, path);
    await openImage(page, FILE);
    await expect(page.locator('[data-studio="editor"]')).toBeVisible();
    await settle(page);
    const was = await drawnColor(page);
    const before = await undos(page);
    await openValues(page);
    await press(page.getByRole('button', { name: words.more }).last());
    await press(page.getByRole(role, { name: words.open }));
    const column = await openValues(page);
    const choice = (value: string) =>
      column.locator(`[data-profile="${value}"]`);
    await expect(choice('file')).toBeChecked();
    await expectNoHorizontalOverflow(page);
    await expectNoCutText(page);
    expect(await wrappedLabels(page)).toEqual([]);

    await press(choice('adobe-rgb'));
    await expect(choice('adobe-rgb')).toBeChecked();
    // A stronger color of the same number: what was least is less.
    await expect
      .poll(async () => {
        const now = await drawnColor(page);
        return Math.max(...now) - Math.min(...now);
      })
      .toBeGreaterThan(Math.max(...was) - Math.min(...was) + 8);
    expect((await retouched(page)).map(({ kind }) => kind)).toEqual([
      'assign-profile',
    ]);
    expect(await undos(page)).toBe(before + 1);
    await press(choice('file'));
    await expect.poll(() => drawnColor(page)).toEqual(was);
    expect(await retouched(page)).toEqual([]);
  });
}
