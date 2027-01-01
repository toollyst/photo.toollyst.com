import type { Page } from '@playwright/test';

import { call } from '../engine/agent';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  settle,
  test,
} from '../fixtures';
import { bar, twoRects } from './spot-print';

/* An ink of its own under a finger: made from a swatch, and its plate seen (docs/build/items/N-21.md). */

const WORDS = {
  '/': { spot: 'Spot color', adjust: 'Adjust', done: 'Done', inks: 'Inks' },
  '/ko': { spot: '별색', adjust: '보정', done: '완료', inks: '잉크' },
} as const;

const inkOf = async (page: Page) => {
  const { library } = (await call(page, 'get_photo', {
    photoId: null,
    detail: null,
  })) as { library: { swatches: { ink?: { name: string } }[] } };
  return library.swatches.map(({ ink }) => ink?.name);
};

export function spotByFinger({ phone }: { phone: boolean }) {
  for (const path of ['/', '/ko'] as const) {
    test(`a swatch is made an ink and its plate seen by a finger: ${path}`, async ({
      page,
    }) => {
      const words = WORDS[path];
      const named = 'Brand 200 C for the cover';
      await twoRects(page, named, path);
      await call(page, 'select', { photoId: null, id: 'source', same: null });
      await settle(page);
      if (phone) {
        await page.getByRole('button', { name: words.adjust }).tap();
      }
      await page.locator('[data-feature="swatches"]').tap();
      await page.getByRole('button', { name: named, exact: true }).tap();
      const spot = page.getByRole('switch', { name: words.spot });
      await spot.tap();
      await expect(spot).toBeChecked();
      await expectNoCutText(page, 'the swatch');
      await expectNoHorizontalOverflow(page);
      expect(await inkOf(page)).toEqual([named]);
      if (phone) {
        await page
          .getByRole('button', { name: words.done, exact: true })
          .first()
          .tap();
      }

      await page.keyboard.press('Shift+y');
      await expect(bar(page)).toBeVisible();
      if (phone) {
        await bar(page)
          .getByRole('button', { name: /^(What is shown|보는 것): / })
          .tap();
        await page
          .getByRole('menuitemradio', { name: words.inks, exact: true })
          .tap();
      } else {
        await bar(page)
          .getByRole('button', { name: words.inks, exact: true })
          .tap();
      }
      const plate = bar(page).getByRole('button', { name: named, exact: true });
      await expect(plate).toHaveAttribute('aria-pressed', 'true');
      await plate.tap();
      await expect(plate).toHaveAttribute('aria-pressed', 'false');
      await expectNoHorizontalOverflow(page);
      const width = page.viewportSize()?.width ?? 0;
      const box = await bar(page).boundingBox();
      expect(box?.x).toBeGreaterThanOrEqual(0);
      expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(width);
    });
  }
}
