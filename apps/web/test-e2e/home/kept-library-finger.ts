import { addLayer, box, call, newCanvas, start } from '../engine/agent';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  LONG_NAME,
  settle,
  test,
  wrappedLabels,
} from '../fixtures';

/* The person's library under a finger (docs/build/items/S-84.md). */

const LIBRARY = {
  photoId: null,
  ids: null,
  kinds: null,
  layers: null,
  name: null,
  at: null,
};

export function libraryByFinger({ widths }: { widths: number[] }) {
  test.use({ diskProfile: true });
  for (const [path, theme, words] of [
    [
      '/',
      'light',
      {
        library: 'Library',
        add: /^Add/,
        use: 'Use the new one',
        see: 'See it',
        leave: 'Leave as it is',
      },
    ],
    [
      '/ko',
      'dark',
      {
        library: '라이브러리',
        add: /^추가/,
        use: '새것으로',
        see: '보기',
        leave: '그대로 두기',
      },
    ],
  ] as const) {
    for (const width of widths) {
      test(`the library is put on a photo and followed by a finger: ${path}, ${width} px wide`, async ({
        page,
      }) => {
        await page.emulateMedia({ colorScheme: theme });
        await page.setViewportSize({
          width,
          height: page.viewportSize()?.height ?? 800,
        });
        await start(page, path);
        const check = async (what: string) => {
          await page.waitForTimeout(400);
          await expectNoCutText(page, what);
          await expectNoHorizontalOverflow(page);
          expect(await wrappedLabels(page), what).toEqual([]);
        };
        const name = LONG_NAME.replace('.png', '');
        const keep = async (fill: string) => {
          const shape = await addLayer(page, 'layer:shape', {
            shape: 'star',
            fill,
            placement: box(0.3, 0.3, 0.4, 0.4),
          });
          await call(page, 'libraries', {
            ...LIBRARY,
            action: 'save',
            layers: [shape.stepId],
            name,
          });
        };
        const first = await newCanvas(page, 600, 400, '#ffffff', 'First');
        await keep('#ff0000');
        const second = await newCanvas(page, 600, 400, '#ffffff', 'Second');
        await settle(page);
        await page.getByRole('button', { name: words.add }).first().tap();
        const tab = page.getByRole('tab', { name: words.library, exact: true });
        await tab.tap();
        await check('tab');
        await page
          .locator('[data-tiles]')
          .getByRole('button', { name, exact: true })
          .tap();
        await expect(tab).toHaveCount(0);
        await settle(page);
        await call(page, 'show', { what: 'photo', photoId: first });
        await keep('#0000ff');
        await call(page, 'show', { what: 'photo', photoId: second });
        const news = page.locator('[data-library-news]');
        await expect(news).toBeVisible();
        await check('news');
        await news.getByRole('button', { name: words.see }).tap();
        await news.getByRole('button', { name: words.use }).tap();
        await expect(news).toHaveCount(0);
        await settle(page);
        await call(page, 'undo', { photoId: null, redo: false });
        await news.getByRole('button', { name: words.leave }).tap();
        await expect(news).toHaveCount(0);
      });
    }
  }
}
