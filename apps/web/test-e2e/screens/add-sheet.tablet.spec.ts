import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  openWithPicker,
  settle,
  test,
  ui,
  wrappedLabels,
} from '../fixtures';
import { openAdd, scene } from './add-sheet';

/*
 * The Add sheet on a tablet: the desktop's, for a finger. Held upright it is
 * right over the dock; on its side, in the middle of the stage.
 */

for (const [held, width, height] of [
  ['upright', 820, 1180],
  ['on its side', 1180, 820],
] as const) {
  test.describe(`held ${held}`, () => {
    test.use({ viewport: { width, height } });

    test('four tiles across, tabs and search for a finger, on the stage', async ({
      page,
    }) => {
      const { dock } = ui(page);
      for (const path of ['/', '/ko']) {
        await page.goto(path);
        await openWithPicker(page, [scene()]);
        const sheet = await openAdd(page);
        await settle(page);
        await expect(sheet.getByRole('combobox')).not.toBeFocused();
        const stage = await page.locator('[data-stage]').boundingBox();
        const under = await dock.boundingBox();
        if (!stage || !under) throw new Error('not laid out');
        for (const tab of await sheet.getByRole('tab').all()) {
          await tab.click();
          await settle(page);
          const name = `${path} ${await tab.innerText()}, ${held}`;
          await expectNoCutText(page, name);
          await expectNoHorizontalOverflow(page);
          expect(await wrappedLabels(page), name).toEqual([]);
          const box = await sheet.boundingBox();
          if (!box) throw new Error('no sheet');
          expect(box.width).toBe(640);
          expect(box.y).toBeGreaterThanOrEqual(stage.y + 15.5);
          expect(box.y + box.height).toBeLessThanOrEqual(
            held === 'upright' ? under.y : stage.y + stage.height - 15.5,
          );
          expect((await tab.boundingBox())?.height).toBeGreaterThanOrEqual(44);
        }
        expect(
          (await sheet.getByRole('combobox').boundingBox())?.height,
        ).toBeGreaterThanOrEqual(44);
        await sheet.getByRole('tab', { name: /^(Filters|필터)$/ }).click();
        const tops = await page
          .locator('[data-tiles] button')
          .evaluateAll((all) =>
            all.map((one) => one.getBoundingClientRect().top),
          );
        expect(tops.filter((top) => top === tops[0])).toHaveLength(4);
      }
    });
  });
}
