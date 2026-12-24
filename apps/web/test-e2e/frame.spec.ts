import type { Page } from '@playwright/test';

import { expect, openWithPicker, photo, settle, test, ui } from './fixtures';

/*
 * The editor's frame (docs/build/items/S-01.md): the room each window leaves
 * the photo, and that nothing that is always there lies over it.
 */

/** A photo as shown, by the window: 3:2, 16:9 and 2:3, the column open and folded. */
const SIZES: [
  width: number,
  height: number,
  open: [number, number][],
  folded: [number, number][],
][] = [
  [
    1440,
    900,
    [
      [1038, 692],
      [1072, 603],
      [461, 692],
    ],
    [
      [1038, 692],
      [1230, 692],
      [461, 692],
    ],
  ],
  [
    1280,
    800,
    [
      [888, 592],
      [912, 513],
      [395, 592],
    ],
    [
      [888, 592],
      [1052, 592],
      [395, 592],
    ],
  ],
  [
    1024,
    768,
    [
      [696, 464],
      [696, 392],
      [373, 560],
    ],
    [
      [840, 560],
      [976, 549],
      [373, 560],
    ],
  ],
  [
    1280,
    600,
    [
      [588, 392],
      [697, 392],
      [261, 392],
    ],
    [
      [588, 392],
      [697, 392],
      [261, 392],
    ],
  ],
  [
    800,
    600,
    [
      [472, 315],
      [472, 266],
      [261, 392],
    ],
    [
      [588, 392],
      [697, 392],
      [261, 392],
    ],
  ],
  [
    640,
    560,
    [
      [312, 208],
      [312, 176],
      [235, 352],
    ],
    [
      [528, 352],
      [592, 333],
      [235, 352],
    ],
  ],
];

const SHAPES = [
  ['3:2', 3000, 2000],
  ['16:9', 3200, 1800],
  ['2:3', 2000, 3000],
] as const;

/** What is over the photo, looked at on a grid of places, whatever it is. */
const over = (page: Page) =>
  ui(page).stage.evaluate((photo) => {
    const box = photo.getBoundingClientRect();
    const found = new Set<string>();
    for (let row = 0; row < 24; row++) {
      for (let column = 0; column < 24; column++) {
        const at = document.elementFromPoint(
          box.left + ((column + 0.5) / 24) * box.width,
          box.top + ((row + 0.5) / 24) * box.height,
        );
        if (at && !at.closest('[data-stage]')) {
          found.add(at.outerHTML.slice(0, 120));
        }
      }
    }
    return [...found];
  });

for (const [index, [shape, width, height]] of SHAPES.entries()) {
  test(`a ${shape} photo has the room its window is meant to leave it, nothing over it`, async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await page.goto('/');
    await openWithPicker(page, [photo('photo.png', width, height)]);
    const { column, stage } = ui(page);
    for (const [w, h, open, folded] of SIZES) {
      await page.setViewportSize({ width: w, height: h });
      for (const [state, sizes] of [
        ['open', open],
        ['folded', folded],
      ] as const) {
        await settle(page);
        if ((await column.isVisible()) !== (state === 'open')) {
          await page.keyboard.press('ControlOrMeta+.');
        }
        await expect(column).toHaveCount(state === 'open' ? 1 : 0);
        await settle(page);
        const box = await stage.boundingBox();
        const where = `${w}×${h}, ${state}`;
        const [wide, tall] = sizes[index];
        expect(Math.abs((box?.width ?? 0) - wide), where).toBeLessThanOrEqual(
          2,
        );
        expect(Math.abs((box?.height ?? 0) - tall), where).toBeLessThanOrEqual(
          2,
        );
        expect(await over(page), where).toEqual([]);
      }
    }
  });
}

test('the row of open photos takes its own room, and none from the photo it is not over', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await page.goto('/');
  await openWithPicker(
    page,
    SHAPES.map(([, width, height], index) =>
      photo(`${index}.png`, width, height),
    ),
  );
  const { stage } = ui(page);
  for (const [w, h, sizes] of [
    [1440, 900, ['930×620', '1072×603', '413×620']],
    [1280, 800, ['780×520', '912×513', '347×520']],
    [1024, 768, ['696×464', '696×392', '325×488']],
  ] as const) {
    await page.setViewportSize({ width: w, height: h });
    for (const [index, size] of sizes.entries()) {
      await page
        .locator('[data-strip]')
        .getByRole('button', { name: `${index}.png`, exact: true })
        .click();
      await expect(
        stage.getByText(`${index}.png`, { exact: true }),
      ).toBeVisible();
      await settle(page);
      const box = await stage.boundingBox();
      const [wide, tall] = size.split('×').map(Number);
      const where = `${w}×${h}, ${SHAPES[index][0]}`;
      expect(Math.abs((box?.width ?? 0) - wide), where).toBeLessThanOrEqual(2);
      expect(Math.abs((box?.height ?? 0) - tall), where).toBeLessThanOrEqual(2);
      expect(await over(page), where).toEqual([]);
    }
  }
});
