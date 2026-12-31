import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  settle,
  test,
  ui,
  wrappedLabels,
} from '../fixtures';
import { expectFingerSized } from '../polish';
import { openThings } from '../selection/find';
import { edgeThere, selectArea } from '../selection/selection';
import { refinedByFinger } from './refine-finger';

refinedByFinger();

const WORDS = {
  en: { path: '/', refine: 'Refine', auto: 'Auto' },
  ko: { path: '/ko', refine: '다듬기', auto: '자동' },
};

for (const [language, words] of Object.entries(WORDS)) {
  test(`on its side, all that refines is in the narrowest column: ${language}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1180, height: 820 });
    await openThings(page, { path: words.path });
    const { column } = ui(page);
    const edge = column.getByRole('separator').first();
    await edge.focus();
    for (let i = 0; i < 60; i++) await page.keyboard.press('ArrowRight');
    await expect
      .poll(async () => (await column.boundingBox())?.width)
      .toBeCloseTo(280, -1);
    await selectArea(page, { kind: 'rect', xy: [0.2, 0.2, 0.3, 0.3] });
    await edgeThere(page);
    await column
      .getByRole('button', { name: words.refine, exact: true })
      .click();
    await settle(page);
    const tiles = {
      views: column.locator('[data-look]'),
      before: column.locator('[data-before]'),
      brushes: column.locator('[data-brush]'),
      auto: column.getByRole('button', { name: words.auto, exact: true }),
    };
    await expectFingerSized(tiles);
    const within = await column.boundingBox();
    const [left, right] = [within?.x ?? 0, within && within.x + within.width];
    for (const [name, of] of Object.entries(tiles)) {
      for (const tile of await of.all()) {
        await expect(tile, name).toBeInViewport({ ratio: 1 });
        const box = await tile.boundingBox();
        expect(box?.x, name).toBeGreaterThanOrEqual(left);
        expect((box?.x ?? 0) + (box?.width ?? 0), name).toBeLessThanOrEqual(
          right ?? 0,
        );
      }
    }
    await expectNoCutText(page);
    await expectNoHorizontalOverflow(page);
    expect(await wrappedLabels(page)).toEqual([]);
  });
}
