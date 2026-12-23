import { openAdd, scene } from './add-sheet';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  openWithPicker,
  settle,
  test,
  ui,
  wrappedLabels,
} from './fixtures';

/* The Filters tab and a point on a tablet, held either way: for a finger. */

for (const [held, width, height] of [
  ['upright', 820, 1180],
  ['on its side', 1180, 820],
] as const) {
  test.describe(`held ${held}`, () => {
    test.use({ viewport: { width, height } });

    test('its headings and points are for a finger, the settings clear of them', async ({
      page,
    }) => {
      const { selectionBar } = ui(page);
      await page.goto('/ko');
      await openWithPicker(page, [scene()]);
      const sheet = await openAdd(page);
      await sheet.getByRole('tab', { name: '필터' }).click();
      const chips = sheet
        .getByRole('navigation', { name: '필터 종류' })
        .getByRole('button');
      for (const chip of await chips.all()) {
        await chip.click();
        await expect(chip).toHaveAttribute('aria-current', 'true');
        await settle(page);
        expect((await chip.boundingBox())?.height).toBeGreaterThanOrEqual(44);
        await expectNoCutText(page, `${await chip.innerText()}, ${held}`);
        await expectNoHorizontalOverflow(page);
        expect(await wrappedLabels(page)).toEqual([]);
      }
      await sheet.getByRole('button', { name: '스포트라이트' }).click();
      await expect(sheet).toBeHidden();
      await settle(page);
      const bar = await selectionBar.boundingBox();
      const points = await page.locator('[data-point]').all();
      expect(points).toHaveLength(2);
      for (const point of points) {
        const box = await point.boundingBox();
        if (!box || !bar) throw new Error('not laid out');
        expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
        expect(
          box.x >= bar.x + bar.width ||
            box.x + box.width <= bar.x ||
            box.y >= bar.y + bar.height ||
            box.y + box.height <= bar.y,
        ).toBe(true);
      }
    });
  });
}
