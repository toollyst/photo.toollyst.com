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
 * A gradient dragged with a finger, and what a fill is made of, for the
 * tablet's and the phone's tests (docs/build/items/S-54.md).
 */

/** A box 150–450 by 100–300 px. */
async function withBox(page: Page, path: string, fillStyle: string) {
  await stubPaper(page);
  await start(page, path);
  await blank(page, ...SIZE);
  await expect(ui(page).stage).toBeVisible();
  await expect(page.locator('[data-slot="toast"]')).toHaveCount(0, {
    timeout: 15_000,
  });
  const { stepId } = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff8800',
    fillEnd: '#0033cc',
    fillStyle,
    strokeWidth: 0,
    placement: { x: 0.25, y: 0.25, width: 0.5, height: 0.5, rotation: 0 },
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

export function gradientByFinger() {
  test('a finger drags a gradient’s line, puts a color on it and takes it away', async ({
    page,
  }) => {
    const id = await withBox(page, '/', 'gradient');
    const finger = await hand(page);
    const { touch, on, spot, lift, tap } = finger;
    await on(
      ui(page)
        .editor.getByRole('button', { name: 'Brush', exact: true })
        .first(),
    );
    await takeOther(page, finger, 'Gradient on the photo');
    await fits(page, 'line');
    await expectFingerSized({
      options: own(page).locator('button:visible:not([style])'),
    });
    const values = async () =>
      (await retouched(page)).find((each) => each.id === id)?.values as Record<
        string,
        unknown
      >;
    // Its end is taken from beside it, and goes up by as much as the finger.
    await touch('touchStart', [await spot(306, 296)]);
    for (const y of [270, 240, 200]) {
      await touch('touchMove', [await spot(300, y)]);
    }
    await expect(page.locator('[data-loupe]')).toBeVisible();
    await lift([await spot(300, 200)]);
    await expect
      .poll(async () => Math.round(Number((await values()).fillTo) / 5) * 5)
      .toBe(50);
    await tap([300, 150]);
    await expect
      .poll(async () => ((await values()).fillStops as unknown[]).length)
      .toBe(1);
    await expect(
      own(page)
        .getByRole('button', { name: /^Color 2/ })
        .first(),
    ).toBeVisible();
  });

  test('in Korean every kind of fill and its colors stand in one line', async ({
    page,
  }) => {
    await withBox(page, '/ko', 'solid');
    const column = await openValues(page);
    const fill = column.locator('[data-fill]');
    await expect(fill).toBeVisible();
    for (const kind of ['solid', 'gradient', 'radial', 'freeform', 'pattern']) {
      await fill.locator(`[data-kind="${kind}"]`).click();
      await expect(fill).toHaveAttribute('data-fill', kind);
      await fits(page, kind);
      await expectFingerSized({
        [kind]: fill.locator('button:visible:not([style])'),
      });
    }
  });
}
