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
  ui,
  wrappedLabels,
} from '../fixtures';
import { openAdd, toolIds } from '../screens/add-sheet';
import { closeValues } from '../screens/column';
import { checked, cutInField, openImageSize } from './image-size';

/*
 * Image size on a phone (360 px wide, the narrowest): a sheet from the
 * bottom, everything in it whole and big enough for a finger.
 */

test.use({ viewport: { width: 360, height: 740 } });

for (const [language, path] of [
  ['English', '/'],
  ['Korean', '/ko'],
] as const) {
  for (const theme of ['light', 'dark'] as const) {
    test(`Image size on a phone: ${language}, ${theme}`, async ({ page }) => {
      await stubUpscaleModel(page);
      await page.emulateMedia({ colorScheme: theme });
      await page.goto(path);
      await openWithPicker(page, [photo('photo.png', 640, 400)]);
      const form = await openImageSize(page);
      // What it makes, and Apply, stay in view however the sheet scrolls.
      await settle(page);
      await expect(form.result).toBeInViewport({ ratio: 1 });
      await expect(form.apply).toBeInViewport({ ratio: 1 });
      await form.scale.fill('200');
      await form.ai.click();
      await form.paper.selectOption('a3');
      await form.enlarge.scrollIntoViewIfNeeded();
      await settle(page);
      await expectNoCutText(page, `Image size on a phone, ${language}`);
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
      // The sheet's own Cancel is 36 px, as on every sheet.
      expect(low.filter(({ height }) => height < 36)).toEqual([]);
      await page.screenshot({
        path: `test-results/image-size-phone-${language}-${theme}.png`,
      });
      await form.apply.click();
      await expect(form.dialog).toBeHidden();
      expect((await checked(page)).size).toEqual({ width: 1280, height: 800 });
    });
  }
}

for (const [language, path] of [
  ['English', '/'],
  ['Korean', '/ko'],
] as const) {
  test(`A size typed in pixels shows its whole scale: ${language}`, async ({
    page,
  }) => {
    await page.goto(path);
    await openWithPicker(page, [photo('photo.png', 640, 400)]);
    const form = await openImageSize(page);
    for (const [width, scale] of [
      ['1111', '173.59'],
      ['7000', '1093.75'],
    ] as const) {
      await form.width.fill(width);
      await expect(form.scale).toHaveValue(scale);
      for (const phone of [360, 375, 390, 412]) {
        await page.setViewportSize({ width: phone, height: 740 });
        await settle(page);
        for (const field of [form.width, form.height, form.scale]) {
          expect(await cutInField(field), `${scale}% at ${phone} px`).toBe(0);
        }
        await expectNoHorizontalOverflow(page);
        expect(await wrappedLabels(page)).toEqual([]);
      }
    }
    await page.setViewportSize({ width: 360, height: 740 });
    await settle(page);
    await page.screenshot({
      path: `test-results/image-size-phone-scale-${language}.png`,
    });
  });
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
  // Its values come up once they are made.
  await expect(ui(page).column).toBeVisible();
  await closeValues(page);
  sheet = await openAdd(page);
  await sheet.getByRole('tab', { name: 'Images' }).click();
  await sheet.getByRole('button', { name: 'Product photo frame' }).click();
  await expect
    .poll(() => toolIds(page))
    .toEqual(['layer:framing', 'layer:colorize']);
});
