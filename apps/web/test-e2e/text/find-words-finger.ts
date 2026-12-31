import type { Page } from '@playwright/test';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  settle,
  test,
  ui,
  wrappedLabels,
} from '../fixtures';
import { expectFingerSized } from '../polish';
import { openValues, valuesButton } from '../screens/column';
import { hand } from '../selection/area-finger';
import { stubSpelling } from './spelling';
import { drawn, said, textThere } from './typing';
import { canvas } from './typing-finger';

/*
 * The words of the photo's texts and their styles with a finger, for the
 * tablet's and the phone's tests (docs/build/items/S-62.md).
 */

const fits = async (page: Page, what: string) => {
  await settle(page);
  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page, what);
  expect(await wrappedLabels(page)).toEqual([]);
};
const words = (page: Page, text: string) =>
  textThere(page, {
    text,
    fit: 'wrap',
    size: 12,
    placement: { x: 0.05, y: 0.05, width: 0.8, height: 0.3, rotation: 0 },
  });

export function wordsByFinger() {
  for (const [path, menu, check, replace, styles] of [
    ['/', 'Change the words', 'Check spelling', 'Find', 'New style from this'],
    ['/ko', '글 고치기', '맞춤법 검사', '찾기', '이 모양으로 새 스타일'],
  ]) {
    test(`words are found, set right and given a style (${path})`, async ({
      page,
    }) => {
      await stubSpelling(page);
      await canvas(page, path);
      await words(page, 'Big sael 몇일');
      await drawn(page);
      const { on } = await hand(page);
      let column = await openValues(page);
      await on(column.getByRole('button', { name: menu, exact: true }));
      await fits(page, 'the menu');
      await on(page.getByRole('menuitem', { name: check, exact: true }));
      const might = page.locator('[data-suggestions]');
      await expect(might.getByRole('button').first()).toBeVisible();
      await fits(page, 'the spelling');
      await expectFingerSized({ words: might.getByRole('button') });
      await on(might.getByRole('button').first());
      await expect.poll(() => said(page)).toEqual(['Big sale 몇일']);
      await on(
        page
          .locator('[data-find-words]')
          .getByRole('button', { name: replace, exact: true }),
      );
      await page.getByRole('searchbox').fill('sale');
      await expect(page.locator('[data-word-now]')).toBeAttached();
      await fits(page, 'finding');
      await page.keyboard.press('Escape');
      if (await valuesButton(page).isVisible()) await openValues(page);
      column = ui(page).column;
      await on(column.locator('[data-text-style] button').first());
      await on(page.getByRole('menuitem', { name: styles, exact: true }));
      await fits(page, 'the name of a style');
      await expect(column.locator('[data-text-style] input')).toBeFocused();
    });
  }
}
