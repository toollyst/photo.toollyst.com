import type { Page } from '@playwright/test';

import { blank } from './area-draw';
import { hand } from './area-finger';
import { openValues } from './column';
import { addLayer, call, start } from './engine/agent';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  settle,
  stubPaper,
  test,
  ui,
  wrappedLabels,
} from './fixtures';
import { own, SIZE, takeOther } from './pen-finger';
import { expectFingerSized } from './polish';
import { retouched } from './retouch';

/*
 * One layer drawn many times over, by a finger, for the tablet's and the
 * phone's tests (docs/build/items/S-56.md).
 */

async function withStar(page: Page, path: string) {
  await stubPaper(page);
  await start(page, path);
  await blank(page, ...SIZE);
  await expect(ui(page).stage).toBeVisible();
  await expect(page.locator('[data-slot="toast"]')).toHaveCount(0, {
    timeout: 15_000,
  });
  const { stepId } = await addLayer(page, 'layer:shape', {
    shape: 'star',
    fill: '#e02020',
    stroke: '#111111',
    strokeWidth: 1,
    placement: { x: 0.1, y: 0.1, width: 0.1, height: 0.15, rotation: 0 },
  });
  const id = String(stepId);
  await call(page, 'select', { photoId: null, id, same: null });
  await settle(page);
  return id;
}

const fits = async (page: Page, where: string) => {
  await settle(page);
  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page, where);
  expect(await wrappedLabels(page), where).toEqual([]);
};

const kindsNow = async (page: Page) =>
  (await retouched(page)).map(({ kind }) => kind);

export function reuseByFinger() {
  test('a finger sprays copies, and changes them', async ({ page }) => {
    await withStar(page, '/');
    const finger = await hand(page);
    const { drag, on } = finger;
    await on(
      ui(page)
        .editor.getByRole('button', { name: 'Brush', exact: true })
        .first(),
    );
    await takeOther(page, finger, 'Spray copies');
    await fits(page, 'the sprayer');
    await expectFingerSized({
      options: own(page).locator('button:visible:not([style])'),
    });
    await drag([
      [150, 250],
      [450, 250],
    ]);
    const count = async () =>
      (
        (await retouched(page)).find(({ kind }) => kind === 'symbols')?.values
          .instances as unknown[] | undefined
      )?.length ?? 0;
    await expect.poll(count).toBeGreaterThan(3);
    const was = await count();
    await on(own(page).locator('[data-way="remove"]'));
    await drag([
      [120, 250],
      [480, 250],
    ]);
    await expect.poll(count).toBeLessThan(was);
  });

  test('in Korean every word of copies and repeats stands in one line', async ({
    page,
  }) => {
    const id = await withStar(page, '/ko');
    const { column } = ui(page);
    const press = async (feature: string) => {
      await openValues(page);
      await column.locator(`[data-feature="${feature}"]`).click();
    };
    await press('linked-copy');
    await expect.poll(() => kindsNow(page)).toContain('instance');
    await openValues(page);
    await column.locator('[data-nine-slice]').click();
    await fits(page, 'a linked copy');
    await call(page, 'select', { photoId: null, id, same: null });
    await press('repeat-layer');
    await expect.poll(() => kindsNow(page)).toContain('repeat');
    await openValues(page);
    for (const way of ['grid', 'mirror', 'radial']) {
      await column.locator(`[data-way="${way}"]`).click();
      await fits(page, way);
    }
    await call(page, 'select', { photoId: null, id, same: null });
    await page.keyboard.press('Shift+S');
    for (const way of [
      'shift',
      'scrunch',
      'size',
      'spin',
      'stain',
      'screen',
      'remove',
      'spray',
    ]) {
      await own(page).locator(`[data-way="${way}"]`).click();
      await fits(page, way);
    }
  });
}
