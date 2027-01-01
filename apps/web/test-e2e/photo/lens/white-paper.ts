import { pixelPng } from '@photo/test-assets';
import type { Page } from '@playwright/test';

import { colorsAt, type Point, photos, start } from '../../engine/agent';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  openWithPicker,
  test,
  ui,
} from '../../fixtures';
import { openGroup } from '../../screens/column';

/*
 * Photos evened by one of plain white paper, what a wide lens did to both
 * (docs/build/items/N-30.md): the files made here, and the Lens group's own
 * way to it, on a screen of any size.
 */

const encode = (light: number) =>
  Math.round(
    255 *
      (light <= 0.0031308 ? light * 12.92 : 1.055 * light ** (1 / 2.4) - 0.055),
  );

/** What the lens leaves of the light at a place (0–1): over a stop less in the corners, redder on the left. */
export function lensLeaves(x: number, y: number): [number, number, number] {
  const r2 = ((x - 0.5) * 1.5) ** 2 + (y - 0.5) ** 2;
  const dark = 1 / (1 + r2) ** 2;
  return [dark * (1 + 0.16 * (0.5 - x)), dark, dark * (1 - 0.12 * (0.5 - x))];
}

/** A picture of `light` (0–1) as that lens takes it. */
export const taken = (
  name: string,
  light: (x: number, y: number) => number,
  [width, height] = [600, 400],
) => ({
  name,
  mimeType: 'image/png',
  buffer: pixelPng(width, height, (px, py) => {
    const [x, y] = [(px + 0.5) / width, (py + 0.5) / height];
    const [r, g, b] = lensLeaves(x, y).map((c) => encode(c * light(x, y)));
    return [r, g, b];
  }),
});

export const paper = (name = 'paper.png') => taken(name, () => 0.6);
/** A wall of one gray, darker in its lower half. */
export const wall = (name = 'wall.png') =>
  taken(name, (_, y) => (y < 0.5 ? 0.5 : 0.2));

/** The corners, the sides and the middle of the wall's upper half. */
export const ALONG: Point[] = [
  [0.02, 0.03],
  [0.98, 0.03],
  [0.02, 0.45],
  [0.5, 0.3],
  [0.98, 0.45],
];

/** How far apart the lights of some pixels are, in any channel: 0 is all alike. */
export function apart(colors: number[][]): number {
  const light = (v: number) =>
    v <= 10.31 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4;
  const all = colors.flat().map(light);
  return Math.max(...all) / Math.min(...all) - 1;
}

const unevenness = async (page: Page, photoId: string | null = null) =>
  apart(await colorsAt(page, ALONG, photoId));

/** The Lens group's part about white paper. */
const part = (page: Page) =>
  ui(page).column.getByRole('region', { name: 'White paper' });

export function whitePaperByHand() {
  test('a photo is evened by one of white paper, the others with it, and let go again', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await start(page);
    await openWithPicker(page, [
      wall('first.png'),
      wall('second.png'),
      paper(),
    ]);
    const open = await photos(page);
    const idOf = (name: string) =>
      open.find((each) => each.name === name)?.photoId as string;
    expect(await unevenness(page, idOf('first.png'))).toBeGreaterThan(0.5);
    await page.locator(`[data-open-photo="${idOf('first.png')}"]`).click();
    await openGroup(page, 'Lens');
    await part(page)
      .getByRole('button', { name: 'Even by a photo of white paper…' })
      .click();
    await expectNoCutText(page);
    await expectNoHorizontalOverflow(page);
    await part(page)
      .locator(`[data-reference="${idOf('paper.png')}"]`)
      .click();
    await expect(part(page)).toContainText('Evened by paper.png');
    await expect
      .poll(() => unevenness(page, idOf('first.png')))
      .toBeLessThan(0.03);
    expect(await unevenness(page, idOf('second.png'))).toBeGreaterThan(0.5);

    await part(page)
      .getByRole('button', { name: 'Even the other open photos too' })
      .click();
    await expect
      .poll(() => unevenness(page, idOf('second.png')))
      .toBeLessThan(0.03);

    await part(page).getByRole('button', { name: 'Turn off' }).click();
    await expect(part(page)).not.toContainText('Evened by');
    await expect
      .poll(() => unevenness(page, idOf('first.png')))
      .toBeGreaterThan(0.5);
  });
}
