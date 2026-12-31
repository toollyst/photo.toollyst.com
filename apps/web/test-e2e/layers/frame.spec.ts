import { expect, openWithPicker, photo, settle, test, ui } from '../fixtures';
import {
  expectAside,
  expectRoom,
  onAPhone,
  openShapes,
  SHAPES,
  showShape,
} from './frame';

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

for (const [index, [shape, width, height]] of SHAPES.entries()) {
  test(`a ${shape} photo has the room its window is meant to leave it, nothing over it`, async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await page.goto('/');
    await openWithPicker(page, [photo('photo.png', width, height)]);
    const { column } = ui(page);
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
        await expectRoom(page, sizes[index], `${w}×${h}, ${state}`);
      }
    }
  });
}

test('the row of open photos takes its own room, and none from the photo it is not over', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await page.goto('/');
  await openShapes(page);
  for (const [w, h, sizes] of [
    [1440, 900, ['930×620', '1072×603', '413×620']],
    [1280, 800, ['780×520', '912×513', '347×520']],
    [1024, 768, ['696×464', '696×392', '325×488']],
  ] as const) {
    await page.setViewportSize({ width: w, height: h });
    for (const [index, size] of sizes.entries()) {
      await showShape(page, index);
      await expectRoom(page, size, `${w}×${h}, ${SHAPES[index][0]}`);
    }
  }
});

// The smallest window the app has: a phone's, with a mouse.
onAPhone(
  [360, 560],
  ['328×219', '328×184', '217×326'],
  ['328×219', '328×184', '155×232'],
);

test('zoomed in, the dock and the open photos are out of the way of what is dragged', async ({
  page,
}) => {
  await page.goto('/');
  await expectAside(page, (page) => ({
    dock: ui(page).dock,
    strip: page.locator('[data-strip]'),
  }));
});
