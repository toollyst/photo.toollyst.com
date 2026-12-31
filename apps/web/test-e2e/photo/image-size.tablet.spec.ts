import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  openWithPicker,
  photo,
  settle,
  stubColorizeModel,
  stubCutoutModel,
  stubUpscaleModel,
  test,
  wrappedLabels,
} from '../fixtures';
import { openAdd, toolIds } from '../screens/add-sheet';
import { checked, openImageSize } from './image-size';

/*
 * Image size on a tablet: the dialog as on a computer, everything in it big
 * enough for a finger.
 */

for (const [language, path] of [
  ['English', '/'],
  ['Korean', '/ko'],
] as const) {
  for (const theme of ['light', 'dark'] as const) {
    test(`Image size on a tablet: ${language}, ${theme}`, async ({ page }) => {
      await stubUpscaleModel(page);
      await page.emulateMedia({ colorScheme: theme });
      await page.goto(path);
      await openWithPicker(page, [photo('photo.png', 640, 400)]);
      const form = await openImageSize(page);
      await form.scale.fill('200');
      await form.ai.click();
      await form.paper.selectOption('a3');
      await form.enlarge.scrollIntoViewIfNeeded();
      await settle(page);
      await expectNoCutText(page, `Image size on a tablet, ${language}`);
      await expectNoHorizontalOverflow(page);
      expect(await wrappedLabels(page)).toEqual([]);
      const low = await form.dialog
        .locator('button:not([aria-label*="About"]):visible, input, select')
        .evaluateAll((all) =>
          all
            .map((each) => ({
              name: each.getAttribute('aria-label') ?? each.textContent,
              height: each.getBoundingClientRect().height,
            }))
            .filter(
              ({ name, height }) => height < 44 && !/도움말/.test(name ?? ''),
            ),
        );
      expect(low).toEqual([]);
      await page.screenshot({
        path: `test-results/image-size-tablet-${language}-${theme}.png`,
      });
      await form.apply.click();
      await expect(form.dialog).toBeHidden();
      expect((await checked(page)).size).toEqual({ width: 1280, height: 800 });
    });
  }
}

test('Colorize and the product photo frame go on from the sheet', async ({
  page,
}) => {
  await stubColorizeModel(page);
  // Kept before the page is there: it is never asked of the network.
  await stubCutoutModel(page);
  await page.goto('/');
  await openWithPicker(page, [photo('photo.png', 640, 400)]);
  let sheet = await openAdd(page);
  await sheet.getByRole('tab', { name: 'Adjustments' }).click();
  await sheet.getByRole('button', { name: 'Colorize', exact: true }).click();
  await expect.poll(() => toolIds(page)).toEqual(['layer:colorize']);
  sheet = await openAdd(page);
  await sheet.getByRole('tab', { name: 'Images' }).click();
  await sheet.getByRole('button', { name: 'Product photo frame' }).click();
  await expect
    .poll(() => toolIds(page))
    .toEqual(['layer:framing', 'layer:colorize']);
});
