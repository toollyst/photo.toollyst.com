import { pixelPng } from '@photo/test-assets';
import type { Page } from '@playwright/test';

import { colorsAt, type Point } from '../engine/agent';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  openWithPicker,
  settle,
  test,
  ui,
} from '../fixtures';

/*
 * Dust on the sensor found and healed by hand (docs/build/items/N-30.md),
 * on a screen of any size: a sky with six specks and a bird.
 */

const W = 900;
const H = 600;

/** Where the specks are (px), how wide (half) and how much light they take. */
export const SPECKS = [
  [150, 120, 9, 0.16],
  [330, 90, 6, 0.14],
  [520, 160, 12, 0.12],
  [700, 110, 8, 0.18],
  [240, 300, 10, 0.15],
  [610, 330, 7, 0.16],
] as const;

/** A sky, each of its specks moved by `by` px. */
export const dustySky = (name: string, by = 0) => ({
  name,
  mimeType: 'image/png',
  buffer: pixelPng(W, H, (x, y) => {
    let k = 1;
    for (const [sx, sy, r, takes] of SPECKS) {
      const d = Math.hypot(x - sx - by, y - sy) / r;
      if (d < 2) k *= 1 - takes / (1 + Math.exp((d - 1) * 6));
    }
    // A little grain, the same each time.
    const grain = ((x * 7919 + y * 104729) % 13) / 13 - 0.5;
    const bird =
      Math.abs(y - 420 - 0.5 * Math.abs(x - 450)) < 3 && Math.abs(x - 450) < 16;
    if (bird) return [30, 32, 36];
    // Light is taken before the curve of the file's numbers.
    const dim = k ** (1 / 2.2);
    const v = y / H;
    return [110 + 60 * v, 150 + 50 * v, 215 + 20 * v].map((c) =>
      Math.round(c * dim + grain),
    ) as [number, number, number];
  }),
});

const at = ([x, y]: readonly number[], by = 0): Point => [
  (x + by + 0.5) / W,
  (y + 0.5) / H,
];

/** How many levels the specks are darker than the sky beside them, each. */
export async function depths(page: Page, photoId: string | null, by = 0) {
  const colors = await colorsAt(
    page,
    SPECKS.flatMap((speck) => [
      at(speck, by),
      at([speck[0] + 3 * speck[2], speck[1]], by),
    ]),
    photoId,
  );
  return SPECKS.map((_, i) => colors[2 * i + 1][1] - colors[2 * i][1]);
}

const rings = (page: Page, on: boolean) =>
  page.locator(`[data-dust] button[aria-pressed="${on}"]`);

export function dustByHand() {
  test('dust is found and healed, one left by its ring, all of it taken back', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await page.goto('/');
    await openWithPicker(page, [dustySky('sky.png')]);
    await expect(page.locator('[data-slot="toast"]')).toHaveCount(0, {
      timeout: 15_000,
    });
    const { editor, column } = ui(page);
    expect(Math.min(...(await depths(page, null)))).toBeGreaterThan(6);
    await editor
      .getByRole('toolbar', { name: 'Photo tools' })
      .getByRole('button', { name: 'Erase', exact: true })
      .click();
    const phone = (page.viewportSize()?.width ?? 0) < 640;
    if (phone) {
      await editor.locator('[data-group-menu]').click();
      await page.getByRole('menuitemradio', { name: 'Dust' }).click();
    } else await column.locator('[data-group-tool="dust"]').click();
    await expect(rings(page, true)).toHaveCount(SPECKS.length, {
      timeout: 15_000,
    });
    await expect(rings(page, false)).toHaveCount(0);
    expect(Math.max(...(await depths(page, null)))).toBeLessThan(4);
    await settle(page);
    await expectNoCutText(page);
    await expectNoHorizontalOverflow(page);

    // One that isn't to be healed.
    await rings(page, true).first().click();
    await expect(rings(page, true)).toHaveCount(SPECKS.length - 1);
    await expect
      .poll(async () => (await depths(page, null)).filter((d) => d > 6).length)
      .toBe(1);

    if (phone) {
      await editor.getByRole('button', { name: 'Options' }).last().click();
      await expect(column).toBeVisible();
    }
    await expect(column.locator('[data-dust-healed]')).toHaveText(
      '5 healed, 1 left',
    );
    await expectNoCutText(page);
    await expectNoHorizontalOverflow(page);
    await column.locator('[data-dust-off]').click();
    await expect(rings(page, true)).toHaveCount(0);
    await expect
      .poll(async () => Math.min(...(await depths(page, null))))
      .toBeGreaterThan(6);
  });
}
