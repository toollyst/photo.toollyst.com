import type { Page } from '@playwright/test';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  openWithPicker,
  photo,
  settle,
  test,
  wrappedLabels,
} from '../fixtures';
import { put } from '../screens/column';
import { historyOf, openHistory, tabOf } from './history';

/*
 * The history under a finger (docs/build/items/S-18.md, criterion 12): on a
 * phone in the sheet of the layers, on an upright tablet under the photo.
 */

/** What is pressed in the history that is smaller than a finger. */
const small = (page: Page) =>
  historyOf(page)
    .history.getByRole('button')
    .evaluateAll((all) =>
      all.flatMap((each) => {
        const { width, height } = each.getBoundingClientRect();
        return Math.min(width, height) < 43.5
          ? [
              `${each.getAttribute('aria-label') ?? each.textContent} ${width} x ${height}`,
            ]
          : [];
      }),
    );

export function historyByFinger() {
  for (const path of ['/', '/ko']) {
    test(`the history is pressed, left and brought back, and snapshots taken (${path})`, async ({
      page,
    }) => {
      const ko = path === '/ko';
      await page.goto(path);
      await openWithPicker(page, [await photo('beach.jpg')]);
      await settle(page);
      await put(page, 'layer:text', { text: 'Hello' });
      await put(page, 'layer:vignette');
      await put(page, 'layer:grain');
      await openHistory(page);
      const { now, line, take, chip, entries } = historyOf(page);
      await expect(entries.getByRole('listitem')).toHaveCount(4);
      await take.tap();
      await page.keyboard.type(ko ? '따뜻하게' : 'Warm');
      await page.keyboard.press('Enter');
      const mine = chip(ko ? '따뜻하게' : 'Warm');
      await expect(mine.locator('img')).toHaveCount(1);
      expect(await small(page)).toEqual([]);
      expect(await wrappedLabels(page)).toEqual([]);
      await expectNoCutText(page);
      await expectNoHorizontalOverflow(page);

      const text = ko ? '텍스트 추가' : 'Add Text';
      await line(text).getByRole('button').first().tap();
      await expect(now).toHaveText(text);
      await put(page, 'layer:shape');
      const left = line(text).getByRole('button', {
        name: ko ? /갈라진 작업 2개/ : /2 edits left here/,
      });
      await expect(left).toBeVisible();
      expect(await small(page)).toEqual([]);
      await left.tap();
      await page.getByRole('menuitem').first().tap();
      await expect(now).toHaveText(ko ? '그레인 추가' : 'Add Grain');
      await tabOf(page, 'layers').tap();
      await expect(historyOf(page).history).toHaveCount(0);
    });
  }
}
