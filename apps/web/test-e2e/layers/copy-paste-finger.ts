import { addLayer, call, newCanvas, setValues, start } from '../engine/agent';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  settle,
  test,
  ui,
  wrappedLabels,
} from '../fixtures';
import { toolIds } from '../screens/add-sheet';
import { openValues } from '../screens/column';

/* A layer copied and pasted by a finger, which has no ⌘C (docs/build/items/S-93.md). */

export function copyByFinger({ widths }: { widths: number[] }) {
  for (const [path, theme, words] of [
    ['/', 'light', { more: 'More', copy: 'Copy', paste: 'Paste the layer' }],
    [
      '/ko',
      'dark',
      { more: '더 보기', copy: '복사', paste: '레이어 붙여넣기' },
    ],
  ] as const) {
    for (const width of widths) {
      test(`a layer is copied and pasted by a finger: ${path}, ${width} px wide`, async ({
        page,
      }) => {
        await page.emulateMedia({ colorScheme: theme });
        await page.setViewportSize({
          width,
          height: page.viewportSize()?.height ?? 800,
        });
        await start(page, path);
        await newCanvas(page, 600, 400, '#ffffff', 'First');
        const star = await addLayer(page, 'layer:shape', { shape: 'star' });
        // Its effects and mask have their own lines in the menu.
        await setValues(page, star.layerId as string, {
          styleShadow: true,
          mask: 'linear',
        });
        await call(page, 'select', {
          photoId: null,
          id: star.stepId,
          same: null,
        });
        await settle(page);
        const { editor } = ui(page);
        const more = editor.getByRole('button', {
          name: words.more,
          exact: true,
        });
        const item = (name: string) =>
          page.getByRole('button', { name, exact: true }).or(
            page.getByRole('menuitem', {
              name: new RegExp(`^${name}(?! as)`),
            }),
          );
        await openValues(page);
        await more.first().tap();
        await expect(item(words.copy)).toBeVisible();
        await page.waitForTimeout(400);
        await expectNoCutText(page, 'the menu');
        await expectNoHorizontalOverflow(page);
        expect(await wrappedLabels(page)).toEqual([]);
        await item(words.copy).tap();
        await newCanvas(page, 600, 400, '#ffffff', 'Second');
        await settle(page);
        await openValues(page);
        await more.first().tap();
        await item(words.paste).tap();
        await expect
          .poll(async () =>
            (await toolIds(page)).filter((id) => id !== 'layer:board'),
          )
          .toEqual(['layer:shape']);
      });
    }
  }
}
