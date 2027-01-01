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
import { openValues } from '../screens/column';
import { hand } from '../selection/area-finger';
import { field, said, texts } from './typing';
import { canvas } from './typing-finger';

/*
 * The letters of a font, lists and the way a paragraph runs with a finger,
 * for the tablet's and the phone's tests (docs/build/items/N-28.md).
 */

const fits = async (page: Page, what: string) => {
  await settle(page);
  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page, what);
  expect(await wrappedLabels(page)).toEqual([]);
};

export function lettersByFinger() {
  for (const [path, text, letters, list, hidden] of [
    [
      '/',
      'Text',
      'Letters of the font',
      'Numbered list',
      'Show spaces and breaks',
    ],
    ['/ko', '텍스트', '글꼴의 글자', '번호 목록', '공백과 줄바꿈 보기'],
  ]) {
    test(`a letter of the font goes in, a text is a list (${path})`, async ({
      page,
    }) => {
      await canvas(page, path);
      const { on } = await hand(page);
      await on(ui(page).dock.getByRole('button', { name: text, exact: true }));
      await expect(field(page)).toBeFocused();
      await page.keyboard.type('ab');
      await page.keyboard.press('Enter');
      await page.keyboard.type('cd');
      await expect.poll(() => said(page)).toEqual(['ab\ncd']);
      const column = await openValues(page);
      const lists = column.locator('[data-text-lists]');
      await on(lists.getByRole('button', { name: list, exact: true }));
      await expect
        .poll(async () => (await texts(page))[0].runs.map((run) => run.list))
        .toEqual(['number']);
      await fits(page, 'the lists');
      await expectFingerSized({ lists: lists.getByRole('button') });
      await on(column.getByRole('button', { name: hidden, exact: true }));
      await expect(page.locator('[data-hidden-letters]')).toHaveAttribute(
        'data-hidden-letters',
        '1',
      );
      await on(column.getByRole('button', { name: letters, exact: true }));
      const picker = column.locator('[data-letter-picker]');
      const letter = picker.getByRole('button', {
        name: '– U+2013',
        exact: true,
      });
      await expect(letter).toBeVisible();
      await fits(page, 'the letters');
      await expectFingerSized({ letter });
      await on(letter);
      await expect.poll(() => said(page)).toEqual(['ab\ncd–']);
    });
  }
}
