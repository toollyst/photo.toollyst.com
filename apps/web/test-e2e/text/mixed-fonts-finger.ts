import { call } from '../engine/agent';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  settle,
  test,
  wrappedLabels,
} from '../fixtures';
import { expectFingerSized } from '../polish';
import { openValues } from '../screens/column';
import { textValues } from './text-layout';
import { drawn, textThere } from './typing';
import { canvas } from './typing-finger';

/* Fonts mixed into a text's with a finger, for the tablet's and the phone's tests. */

export function mixingByFinger() {
  for (const [path, numbers, match] of [
    ['/', 'Numbers', 'Match the size'],
    ['/ko', '숫자', '크기 맞추기'],
  ]) {
    test(`the numbers of a text in another font, by taps (${path})`, async ({
      page,
    }) => {
      await canvas(page, path);
      const id = await textThere(page, {
        text: '값 1,200원',
        fit: 'wrap',
        size: 12,
        mix: 'latin "serif"; digits "mono" size 80',
        placement: { x: 0.05, y: 0.05, width: 0.8, height: 0.3, rotation: 0 },
      });
      await call(page, 'select', { photoId: null, id });
      await drawn(page);
      const column = await openValues(page);
      const part = column.locator('[data-mixed-fonts]');
      await part
        .getByRole('button', { name: numbers, exact: false })
        .last()
        .tap();
      await part.getByRole('button', { name: match }).tap();
      await expect
        .poll(async () => String((await textValues(page)).mix))
        .not.toContain('size 80');
      await settle(page);
      await expectNoHorizontalOverflow(page);
      await expectNoCutText(page, 'mixed fonts');
      expect(await wrappedLabels(page)).toEqual([]);
      await expectFingerSized({ buttons: part.getByRole('button') });
    });
  }
}
