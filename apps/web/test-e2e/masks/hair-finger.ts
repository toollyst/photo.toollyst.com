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
import { areaStage } from '../selection/area-draw';
import { hand } from '../selection/area-finger';
import { expectHair, hairButton, hairNow, openHairy } from './hair';

/*
 * The hair along an edge found under a finger, for the tablet's and the
 * phone's tests (docs/build/items/A-06.md).
 */

const WORDS = {
  en: {
    path: '/',
    tool: /^Tool: /,
    pick: 'Refine selection',
    refine: 'Refine',
    options: 'Options',
  },
  ko: {
    path: '/ko',
    tool: /^도구: /,
    pick: '선택 다듬기',
    refine: '다듬기',
    options: '옵션',
  },
};

export function hairByFinger() {
  for (const [language, words] of Object.entries(WORDS)) {
    test(`a tap finds the hair along the edge, and another lets go of it: ${language}`, async ({
      page,
    }) => {
      await openHairy(page, { path: words.path });
      await expect(page.locator('[data-slot="toast"]')).toHaveCount(0, {
        timeout: 15_000,
      });
      const before = await hairNow(page);
      const { editor, column } = ui(page);
      const isPhone = (page.viewportSize()?.width ?? 0) < 640;
      const finger = await hand(page);
      if (isPhone) {
        await editor
          .getByRole('toolbar', { name: /^(Photo tools|사진 도구)$/ })
          .getByRole('button')
          .first()
          .tap();
        await finger.on(editor.getByRole('button', { name: words.tool }));
        await finger.on(
          page.getByRole('menuitem', { name: words.pick, exact: true }),
        );
        await expect(areaStage(page)).toBeVisible();
        await editor
          .getByRole('button', { name: words.options, exact: true })
          .tap();
      } else {
        await finger.on(
          column.getByRole('button', { name: words.refine, exact: true }),
        );
      }
      await expect(hairButton(page)).toBeVisible();
      await settle(page);
      await expectFingerSized({ hair: hairButton(page) });
      expect(await wrappedLabels(page)).toEqual([]);
      await expectNoCutText(page);
      await expectNoHorizontalOverflow(page);
      await finger.on(hairButton(page));
      await expect(hairButton(page)).toHaveAttribute('aria-pressed', 'true');
      await expectHair(page);
      await finger.on(hairButton(page));
      await expect
        .poll(async () => (await hairNow(page)).digest)
        .toBe(before.digest);
    });
  }
}
