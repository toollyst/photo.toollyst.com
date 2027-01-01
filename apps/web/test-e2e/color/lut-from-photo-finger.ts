import { addLayer, newCanvas, start } from '../engine/agent';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  settle,
  test,
  ui,
  wrappedLabels,
} from '../fixtures';

/** A photo's colors made a LUT on a phone and a tablet: all of it there, in both languages and themes. */
export function lutFromPhotoByFinger({ widths }: { widths: number[] }) {
  for (const [path, theme, find, title, keep, added] of [
    [
      '/',
      'light',
      'Find a command',
      'This photo’s colors as a LUT',
      'Keep in my LUTs',
      '1 LUT added',
    ],
    [
      '/ko',
      'dark',
      '기능 찾기',
      '이 사진의 색을 LUT로',
      '내 LUT에 두기',
      /LUT 1개/,
    ],
  ] as const) {
    for (const width of widths) {
      test(`a photo’s colors are kept as a LUT: ${path}, ${width} px wide`, async ({
        page,
      }) => {
        await page.emulateMedia({ colorScheme: theme });
        await page.setViewportSize({
          width,
          height: page.viewportSize()?.height ?? 800,
        });
        await start(page, path);
        await newCanvas(page, 600, 400, '#808080', 'A photo of gray');
        await addLayer(page, 'layer:adjust', { contrast: 30 });
        await addLayer(page, 'layer:grain');
        await settle(page);
        await ui(page).topBar.getByRole('button', { name: find }).tap();
        const finder = page.getByRole('dialog', { name: find });
        await finder.getByRole('combobox').fill(title);
        await finder.getByRole('option').first().tap();
        const dialog = page.getByRole('dialog', {
          name: path === '/' ? 'Colors as a LUT' : '색을 LUT로',
        });
        await expect(dialog.getByRole('listitem')).toHaveCount(1);
        await page.waitForTimeout(400);
        await expectNoCutText(page, 'the dialog');
        await expectNoHorizontalOverflow(page);
        expect(await wrappedLabels(page)).toEqual([]);
        await dialog.getByRole('button', { name: keep }).tap();
        await expect(page.getByText(added)).toBeVisible({ timeout: 20_000 });
      });
    }
  }
}
