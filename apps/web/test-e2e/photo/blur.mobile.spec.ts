import type { Page } from '@playwright/test';
import { startWithEveryModel } from '../engine/models/every-model';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  openWithPicker,
  settle,
  test,
  wrappedLabels,
} from '../fixtures';
import { blurred, DEPTH_IS_BLUE, depths } from './blur';
import { blurByFinger, own, take } from './blur-finger';

/* A blur on a phone. */

test.use({ viewport: { width: 390, height: 844 } });

blurByFinger();

/** The words of the row under the photo that another control lies over. */
const coveredWords = (page: Page) =>
  own(page).evaluate((row) => {
    const out: string[] = [];
    const controls = [
      ...row.querySelectorAll(
        'button, [data-slot="slider-track"], [data-slot="slider-thumb"]',
      ),
    ];
    const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const range = document.createRange();
      range.selectNodeContents(node);
      const words = range.getBoundingClientRect();
      // What is only read aloud has no room of its own.
      if (words.width <= 1 || node.parentElement?.closest('.sr-only')) continue;
      for (const each of controls) {
        if (each.contains(node)) continue;
        const box = each.getBoundingClientRect();
        const over =
          Math.min(words.right, box.right) - Math.max(words.left, box.left);
        const tall =
          Math.min(words.bottom, box.bottom) - Math.max(words.top, box.top);
        if (over > 0.5 && tall > 0.5) {
          out.push(
            `"${node.textContent}" under ${each.getAttribute('data-slot')} by ${over.toFixed(1)} px`,
          );
        }
      }
    }
    return out;
  });

for (const [path, tools] of [
  ['/', ['Pick focus', 'Paint focus', 'Place pins', 'Draw lines']],
  ['/ko', ['초점 찍기', '초점 칠하기', '핀 놓기', '선 긋기']],
] as const) {
  test(`every tool's row stands clear on the narrowest phones: ${path}`, async ({
    page,
  }) => {
    await startWithEveryModel(page, {
      items: ['depth'],
      nearness: DEPTH_IS_BLUE,
    });
    await page.goto(path);
    await openWithPicker(page, [depths()]);
    for (const [index, method] of [
      'depth',
      'depth',
      'field',
      'path',
    ].entries()) {
      // The two of the depth on one blur, the others each on its own.
      if (index !== 1) await blurred(page, null, { method, focalDepth: 60 });
      await take(page, tools[index]);
      for (const width of [360, 390, 412]) {
        await page.setViewportSize({ width, height: 844 });
        await settle(page);
        const where = `${tools[index]} at ${width}`;
        expect(await coveredWords(page), where).toEqual([]);
        expect(await wrappedLabels(page), where).toEqual([]);
        await expectNoCutText(page, where);
        await expectNoHorizontalOverflow(page);
      }
      await own(page)
        .getByRole('button', { name: /^(Done|완료)$/ })
        .tap();
    }
  });
}
