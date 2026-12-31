import type { Page } from '@playwright/test';
import { call, start } from '../engine/agent';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  settle,
  test,
  ui,
  wrappedLabels,
} from '../fixtures';
import {
  areaStage,
  blank,
  onScreen,
  photoBox,
  pixelUnder,
  pull,
  take,
  title,
  type XY,
} from './area-draw';
import { edgeThere, maskOf, selectArea, selectedNow } from './selection';

/*
 * Drawing a selection by hand (docs/build/items/S-20.md): the rectangle and
 * the ellipse to the pixel at any zoom, the lasso and the polygon, the four
 * ways to combine, and nothing of it lost.
 */

const MOD = process.platform === 'darwin' ? 'Meta' : 'Control';
const undo = (page: Page) => page.keyboard.press(`${MOD}+z`);
const redo = (page: Page) => page.keyboard.press(`Shift+${MOD}+z`);

const zoomNow = (page: Page) =>
  page
    .locator('[data-stage]')
    .first()
    .evaluate((stage) => Number((stage as HTMLElement).dataset.zoom));

/** Zooms about the middle of the photo, fitted when 0. */
async function zoomTo(page: Page, zoom: number) {
  await page.keyboard.press(`${MOD}+0`);
  for (let i = 0; i < 40 && zoom && (await zoomNow(page)) < zoom; i++) {
    await page.keyboard.press(`${MOD}+=`);
    await page.waitForTimeout(20);
  }
  await page.waitForTimeout(50);
}

/** The box from the pixel pressed to the one let go of, both in it. */
const boxOf = ([ax, ay]: XY, [bx, by]: XY) => [
  Math.min(ax, bx),
  Math.min(ay, by),
  Math.abs(bx - ax) + 1,
  Math.abs(by - ay) + 1,
];

const pieces = (page: Page) => page.locator('[data-first-point]');

/** The tool in hand, as the column's own row of them says. */
const held = (page: Page, tool: string) =>
  expect(
    ui(page)
      .column.locator('[data-bar]')
      .getByRole('button', { name: tool, exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');

test('a rectangle and an ellipse are the pixels from the one pressed to the one let go of, at any zoom', async ({
  page,
}) => {
  await start(page);
  const size: XY = [6000, 4000];
  await blank(page, ...size);
  const { stage } = ui(page);
  await expect(stage).toBeVisible();
  for (const zoom of [0, 1, 8]) {
    await zoomTo(page, zoom);
    const room = await photoBox(page);
    const middle: XY = [
      room.left + room.width / 2,
      room.top + room.height / 2,
    ].map(Math.round) as XY;
    const from: XY = [middle[0] - 121, middle[1] - 83];
    const to: XY = [middle[0] + 90, middle[1] + 71];
    const [a, b] = [
      await pixelUnder(page, size, from),
      await pixelUnder(page, size, to),
    ];
    const box = boxOf(a, b);

    await take(page, 'm');
    await pull(page, [from, to]);
    const rect = await maskOf(page);
    expect(rect?.box, `at ${zoom}`).toEqual(box);
    expect(rect?.between).toBe(0);
    expect(rect?.all).toBe(box[2] * box[3]);

    // The same ellipse as an agent's in that box, to the byte.
    await page.keyboard.press(`${MOD}+d`);
    await take(page, 'Shift+M');
    await pull(page, [to, from]);
    const round = await maskOf(page);
    await selectArea(page, {
      kind: 'ellipse',
      xy: [
        box[0] / size[0],
        box[1] / size[1],
        box[2] / size[0],
        box[3] / size[1],
      ],
    });
    expect(round?.digest).toBe((await maskOf(page))?.digest);
    expect(round?.box).toEqual(box);
    await page.keyboard.press(`${MOD}+d`);
    await page.keyboard.press('Escape');
  }
});

/** A 600 × 400 canvas fitted at its own size: a pixel of it is one of the screen. */
async function small(page: Page) {
  await start(page);
  await blank(page, 600, 400);
  await expect(ui(page).stage).toBeVisible();
  expect(await zoomNow(page)).toBe(1);
}
const SMALL: XY = [600, 400];
const at = (page: Page, x: number, y: number) => onScreen(page, SMALL, [x, y]);

test('⇧ and ⌥ shape it, or say how it combines when something is selected; Space moves it', async ({
  page,
}) => {
  await small(page);
  await take(page, 'm');
  const box = async () => (await maskOf(page))?.box;

  // Nothing selected: held before the press too, they shape it.
  await page.keyboard.down('Shift');
  await pull(page, [await at(page, 100, 100), await at(page, 180, 130)]);
  await page.keyboard.up('Shift');
  expect(await box()).toEqual([100, 100, 81, 81]);
  await page.keyboard.press(`${MOD}+d`);
  await page.keyboard.down('Alt');
  await pull(page, [await at(page, 300, 200), await at(page, 340, 230)]);
  await page.keyboard.up('Alt');
  expect(await box()).toEqual([260, 170, 81, 61]);

  // Selected: held before, ⇧ adds; let go of and pressed again it is a square.
  await page.keyboard.down('Shift');
  await expect(page.locator('[data-change="add"]')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await pull(page, [await at(page, 400, 50), await at(page, 440, 60)], {
    hold: true,
  });
  await page.keyboard.up('Shift');
  await expect(page.locator('[data-change="add"]')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.keyboard.down('Shift');
  await page.mouse.move(...(await at(page, 441, 61)));
  await page.mouse.up();
  await page.keyboard.up('Shift');
  await expect(page.locator('[data-change="replace"]')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  const both = await maskOf(page, [
    [300, 200],
    [441, 91],
    [441, 92],
  ]);
  expect(both?.values).toEqual([255, 255, 0]);
  expect(both?.all).toBe(81 * 61 + 42 * 42);

  // Space moves what is drawn, and the hand is not taken for it.
  await page.keyboard.press(`${MOD}+d`);
  await pull(page, [await at(page, 100, 100), await at(page, 150, 140)], {
    hold: true,
  });
  await page.keyboard.down('Space');
  await page.mouse.move(...(await at(page, 250, 180)), { steps: 5 });
  await page.keyboard.up('Space');
  await page.mouse.move(...(await at(page, 270, 190)));
  await page.mouse.up();
  await expect(page.getByTestId('stage-hand')).toHaveCount(0);
  expect(await box()).toEqual([200, 140, 71, 51]);
});

test('a ratio and a size of its own, as set; the options stay from one tool to the next', async ({
  page,
}) => {
  await small(page);
  await take(page, 'm');
  const { column } = ui(page);
  const shape = column.getByRole('combobox', { name: 'Its shape' });
  const field = (name: string) =>
    column.getByRole('spinbutton', { name, exact: true });
  await expect(field('Width')).toBeDisabled();
  await shape.selectOption({ label: 'Ratio' });
  await field('Width').fill('3');
  await field('Height').fill('2');
  await pull(page, [await at(page, 100, 100), await at(page, 189, 110)]);
  expect((await maskOf(page))?.box).toEqual([100, 100, 90, 60]);

  await take(page, 'Shift+M');
  await expect(shape.locator('option:checked')).toHaveText('Ratio');
  await shape.selectOption({ label: 'Pixels' });
  await field('Width').fill('120');
  await field('Height').fill('1');
  await areaStage(page).focus();
  await take(page, 'm');
  await held(page, 'Rectangle');
  // A press puts it, where a drag takes it.
  await page.mouse.click(...(await at(page, 300, 50)));
  expect((await maskOf(page))?.box).toEqual([300, 50, 120, 1]);
  expect((await maskOf(page))?.between).toBe(0);
  await pull(page, [await at(page, 40, 300), await at(page, 200, 320)]);
  expect((await maskOf(page))?.box).toEqual([200, 320, 120, 1]);
  // Setting them is no edit: what Undo takes back is what was drawn.
  await undo(page);
  expect((await maskOf(page))?.box).toEqual([300, 50, 120, 1]);
});

test('a shape goes past the photo as it is; near the stage’s edge the photo comes along, and the start stays on its pixel', async ({
  page,
}) => {
  await small(page);
  await take(page, 'Shift+M');
  // Pressed off the photo, let go of on it.
  const from = await at(page, -40, -30);
  await pull(page, [from, await at(page, 99, 69)]);
  const drawn = await maskOf(page);
  expect(drawn?.box?.slice(0, 2)).toEqual([0, 0]);
  await selectArea(page, {
    kind: 'ellipse',
    xy: [-40 / 600, -30 / 400, 140 / 600, 100 / 400],
  });
  expect((await maskOf(page))?.digest).toBe(drawn?.digest);

  // Zoomed in: dragged to the edge, there is more of it than the window has.
  await page.keyboard.press(`${MOD}+d`);
  await zoomTo(page, 8);
  await take(page, 'm');
  const stage = await page.locator('[data-stage]').first().boundingBox();
  if (!stage) throw new Error('no stage');
  const press: XY = [
    Math.round(stage.x + stage.width / 2),
    Math.round(stage.y + stage.height / 2),
  ];
  const start0 = await pixelUnder(page, SMALL, press);
  await page.mouse.move(...press);
  await page.mouse.down();
  const edge: XY = [Math.round(stage.x + stage.width - 2), press[1] + 20];
  await page.mouse.move(...edge, { steps: 5 });
  const before = await photoBox(page);
  await expect
    .poll(async () => before.left - (await photoBox(page)).left)
    .toBeGreaterThan(300);
  // The wheel zooms in the middle of it: the start is where it was.
  await page.mouse.move(edge[0] - 200, edge[1], { steps: 3 });
  await page.keyboard.down(MOD);
  await page.mouse.wheel(0, 60);
  await page.keyboard.up(MOD);
  await page.waitForTimeout(100);
  const end = await pixelUnder(page, SMALL, [edge[0] - 200, edge[1]]);
  await page.mouse.up();
  expect((await maskOf(page))?.box).toEqual(boxOf(start0, end));
});

test('a press off what is selected lets it go, one undo; not when it adds, nor with a polygon', async ({
  page,
}) => {
  await small(page);
  await take(page, 'm');
  await pull(page, [await at(page, 100, 100), await at(page, 199, 199)]);
  // On it, a press alone is nothing.
  await page.mouse.click(...(await at(page, 150, 150)));
  await expect(title(page)).toHaveText('Selection · Rectangle');
  await page.keyboard.down('Shift');
  await page.mouse.click(...(await at(page, 400, 300)));
  await page.keyboard.up('Shift');
  await expect(title(page)).toHaveText('Selection · Rectangle');
  await page.mouse.click(...(await at(page, 400, 300)));
  await expect(title(page)).toHaveText('Rectangle');
  expect(await selectedNow(page)).toBeUndefined();
  await undo(page);
  await expect(title(page)).toHaveText('Selection · Rectangle');
  await take(page, 'Shift+L');
  await page.mouse.click(...(await at(page, 400, 300)));
  await expect(title(page)).toHaveText('Selection · Rectangle');
  await expect(pieces(page)).toHaveAttribute('data-pieces', '1');
});

/** Clicks these pixels of the small canvas, one after another. */
async function points(page: Page, ...places: XY[]) {
  for (const [x, y] of places)
    await page.mouse.click(...(await at(page, x, y)));
}
test('a polygon of presses and drags closes at its first point, by Enter, by two presses, and never on a line', async ({
  page,
}) => {
  await small(page);
  await take(page, 'Shift+L');
  const corner = async (x: number, y: number) => {
    // Its corner within a pixel: in half a pixel inside, out one outside.
    const mask = await maskOf(page, [
      [x + 1, y + 1],
      [x - 2, y - 2],
    ]);
    expect(mask?.values).toEqual([255, 0]);
  };

  // Presses, a stretch by hand, and the first point again.
  await points(page, [100, 100], [300, 100]);
  await pull(page, [
    await at(page, 300, 200),
    await at(page, 260, 240),
    await at(page, 200, 220),
    await at(page, 100, 200),
  ]);
  await expect(pieces(page)).toHaveAttribute('data-pieces', '3');
  expect(await selectedNow(page)).toBeUndefined();
  await page.mouse.move(...(await at(page, 103, 103)));
  await expect(pieces(page)).toHaveAttribute('data-first-point', 'closes');
  await points(page, [103, 103]);
  await expect(pieces(page)).toHaveCount(0);
  await expect(title(page)).toHaveText('Selection · Lasso');
  await corner(100, 100);
  await held(page, 'Polygon');

  // Two presses in one place: the first is a corner, the second closes.
  await points(page, [400, 50], [500, 50], [500, 150]);
  await page.mouse.dblclick(...(await at(page, 400, 150)));
  await expect(pieces(page)).toHaveCount(0);
  const [inside, before] = (
    await maskOf(page, [
      [499, 60],
      [200, 150],
    ])
  )?.values ?? [0, 0];
  expect([inside, before]).toEqual([255, 0]);
  await corner(400, 50);

  // Points on a line don't close, whichever way.
  await points(page, [50, 300], [100, 300], [150, 300]);
  await page.keyboard.press('Enter');
  await page.mouse.dblclick(...(await at(page, 200, 300)));
  await expect(pieces(page)).toHaveAttribute('data-pieces', '4');
  await points(page, [200, 350]);
  await page.keyboard.press('Enter');
  await expect(pieces(page)).toHaveCount(0);
  await held(page, 'Polygon');

  // One drag all the way round is one stretch, and Enter closes it.
  await page.keyboard.press(`${MOD}+d`);
  await pull(page, [
    await at(page, 300, 200),
    await at(page, 400, 200),
    await at(page, 400, 300),
    await at(page, 300, 300),
    await at(page, 280, 240),
  ]);
  await expect(pieces(page)).toHaveAttribute('data-pieces', '1');
  await page.keyboard.press('Enter');
  await expect(title(page)).toHaveText('Selection · Lasso');
  // Back at its first point, a drag closes it itself.
  await page.keyboard.press(`${MOD}+d`);
  await pull(page, [
    await at(page, 100, 100),
    await at(page, 200, 100),
    await at(page, 200, 200),
    await at(page, 103, 102),
  ]);
  await expect(title(page)).toHaveText('Selection · Lasso');
  await expect(pieces(page)).toHaveCount(0);
});

test('⇧ pressed anew holds a polygon’s side to 45°, adding or taking away too, and what it does stays', async ({
  page,
}) => {
  await small(page);
  await take(page, 'm');
  await pull(page, [await at(page, 0, 0), await at(page, 599, 399)]);
  await take(page, 'Shift+L');
  const subtract = page.locator('[data-change="subtract"]');
  await page.keyboard.down('Alt');
  await points(page, [100, 100]);
  await page.keyboard.up('Alt');
  await expect(subtract).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.down('Shift');
  await expect(subtract).toHaveAttribute('aria-pressed', 'true');
  await points(page, [300, 108]);
  await page.keyboard.up('Shift');
  await points(page, [300, 300], [100, 300]);
  await page.keyboard.press('Enter');
  // Level from the first corner, though the hand was 8 px lower.
  const mask = await maskOf(page, [
    [290, 102],
    [290, 98],
    [200, 200],
    [400, 200],
  ]);
  expect(mask?.values).toEqual([0, 255, 0, 255]);
  await expect(page.locator('[data-change="replace"]')).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  // The buttons change what waits, and no point of it.
  await points(page, [400, 50], [500, 50], [500, 150]);
  await page.locator('[data-change="intersect"]').click();
  await expect(pieces(page)).toHaveAttribute('data-pieces', '3');
  // Taken back and put again at once: no second press of the same.
  await undo(page);
  await points(page, [500, 150]);
  await expect(page.locator('[data-change="intersect"]')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.keyboard.press('Enter');
  const crossed = await maskOf(page, [
    [490, 60],
    [550, 200],
  ]);
  expect(crossed?.values).toEqual([255, 0]);
});

test('a lasso closes as it is let go of; with ⌥ pressed anew it goes on by corners', async ({
  page,
}) => {
  await small(page);
  await take(page, 'l');
  const loop = async (x: number, y: number) =>
    Promise.all(
      (
        [
          [x, y],
          [x + 80, y],
          [x + 80, y + 80],
          [x, y + 80],
        ] as XY[]
      ).map((place) => at(page, ...place)),
    );
  await pull(page, await loop(100, 100));
  await expect(title(page)).toHaveText('Selection · Lasso');
  await expect(pieces(page)).toHaveCount(0);
  expect((await maskOf(page, [[140, 140]]))?.values).toEqual([255]);

  // ⌥ held before the press takes away, and closes at once.
  await page.keyboard.down('Alt');
  await pull(page, await loop(120, 120));
  await page.keyboard.up('Alt');
  await expect(pieces(page)).toHaveCount(0);
  expect(
    (
      await maskOf(page, [
        [140, 140],
        [110, 110],
      ])
    )?.values,
  ).toEqual([0, 255]);

  // Pressed in the middle of it, let go of with it: corners from there.
  await page.keyboard.press(`${MOD}+d`);
  await pull(page, [await at(page, 300, 100), await at(page, 400, 100)], {
    hold: true,
  });
  await page.keyboard.down('Alt');
  await page.mouse.up();
  await page.keyboard.up('Alt');
  await expect(pieces(page)).toHaveAttribute('data-pieces', '1');
  await points(page, [400, 200], [300, 200]);
  await expect(pieces(page)).toHaveAttribute('data-pieces', '3');
  await page.keyboard.press('Enter');
  expect((await maskOf(page, [[350, 150]]))?.values).toEqual([255]);
  await held(page, 'Lasso');
});

test('points put are never lost: a zoom, the hand, another photo, and an Undo each', async ({
  page,
}) => {
  await small(page);
  await take(page, 'm');
  await pull(page, [await at(page, 50, 50), await at(page, 399, 299)]);
  const old = await maskOf(page);
  await take(page, 'Shift+L');
  await page.keyboard.down('Shift');
  await points(page, [100, 100]);
  await page.keyboard.up('Shift');
  await points(page, [200, 100]);
  // A drag on what is selected draws, now that there are points.
  await pull(page, [await at(page, 210, 110), await at(page, 210, 200)]);
  await expect(pieces(page)).toHaveAttribute('data-pieces', '3');
  expect((await maskOf(page))?.digest).toBe(old?.digest);
  // Nor do the arrows push it.
  await page.keyboard.press('ArrowRight');
  expect((await maskOf(page))?.digest).toBe(old?.digest);

  // The dock's hand is lent: the view moves, and the tool is there after.
  const hand = ui(page).dock.getByRole('button', { name: 'Hand' });
  await hand.click();
  await expect(hand).toHaveAttribute('aria-pressed', 'true');
  await zoomTo(page, 2);
  const [x, y] = await at(page, 300, 200);
  await pull(page, [
    [x, y],
    [x - 60, y - 40],
  ]);
  await expect(pieces(page)).toHaveAttribute('data-pieces', '3');
  await hand.click();
  await expect(page.getByTestId('stage-hand')).toHaveCount(0);
  await held(page, 'Polygon');
  await page.keyboard.press('h');
  await expect(page.getByTestId('stage-hand')).toHaveCount(1);
  // Leaving the window gives back only what a key held lent.
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await expect(page.getByTestId('stage-hand')).toHaveCount(1);
  await page.keyboard.press('h');
  await expect(page.getByTestId('stage-hand')).toHaveCount(0);

  // Another photo, and back.
  const { photos } = await call(page, 'list_photos');
  const [{ photoId }] = photos as { photoId: string }[];
  await blank(page, 300, 200);
  await expect(pieces(page)).toHaveCount(0);
  await call(page, 'show', { what: 'photo', photoId });
  await expect(pieces(page)).toHaveAttribute('data-pieces', '3');
  await zoomTo(page, 0);

  // Backspace and Undo take one each, Redo brings one back.
  await points(page, [120, 250]);
  await expect(pieces(page)).toHaveAttribute('data-pieces', '4');
  await page.keyboard.press('Backspace');
  await expect(pieces(page)).toHaveAttribute('data-pieces', '3');
  await undo(page);
  await expect(pieces(page)).toHaveAttribute('data-pieces', '2');
  await redo(page);
  await expect(pieces(page)).toHaveAttribute('data-pieces', '3');
  expect((await maskOf(page))?.digest).toBe(old?.digest);
});

test('the Undo right after closing or dropping gives back the tool, its points and what they do', async ({
  page,
}) => {
  await small(page);
  await take(page, 'm');
  await pull(page, [await at(page, 50, 50), await at(page, 399, 299)]);
  const old = await maskOf(page);
  const four: XY[] = [
    [100, 100],
    [200, 100],
    [200, 200],
    [100, 200],
  ];
  const begin = async () => {
    // Its key puts it down when it is in hand.
    const chip = ui(page).column.getByRole('button', {
      name: 'Polygon',
      exact: true,
    });
    if (!(await chip.count())) await page.keyboard.press('m');
    await ui(page)
      .column.locator('[data-bar]')
      .getByRole('button', { name: 'Polygon', exact: true })
      .click();
    await held(page, 'Polygon');
    await page.keyboard.down('Alt');
    await points(page, four[0]);
    await page.keyboard.up('Alt');
    await points(page, ...four.slice(1));
  };
  const back = async () => {
    await undo(page);
    await expect(pieces(page)).toHaveAttribute('data-pieces', '4');
    await held(page, 'Polygon');
    await expect(page.locator('[data-change="subtract"]')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect((await maskOf(page))?.digest).toBe(old?.digest);
  };
  await begin();
  // Enter; two presses; V by mistake, which takes the tool too.
  await page.keyboard.press('Enter');
  await expect(pieces(page)).toHaveCount(0);
  expect((await maskOf(page, [[150, 150]]))?.values).toEqual([0]);
  await back();
  await page.keyboard.press('v');
  await expect(areaStage(page)).toHaveCount(0);
  expect((await maskOf(page, [[150, 150]]))?.values).toEqual([0]);
  await back();
  // Made again by Redo, and given back again.
  await page.keyboard.press('Enter');
  await undo(page);
  await expect(pieces(page)).toHaveCount(1);
  await redo(page);
  await expect(pieces(page)).toHaveCount(0);
  expect((await maskOf(page, [[150, 150]]))?.values).toEqual([0]);
  await back();
  // Given back and dropped, they are gone: Undo is the rectangle's.
  await page.keyboard.press('Escape');
  await undo(page);
  await expect(pieces(page)).toHaveCount(0);
  expect(await selectedNow(page)).toBeUndefined();
  await redo(page);
  expect((await maskOf(page))?.digest).toBe(old?.digest);
  // Never closed, dropped by Escape: the tool stays, and Undo gives them back.
  await begin();
  await page.keyboard.press('Escape');
  await expect(pieces(page)).toHaveCount(0);
  await held(page, 'Polygon');
  await back();
  // By its button, the same: dropped once more, they are gone for good.
  await ui(page).column.getByRole('button', { name: 'Discard points' }).click();
  await expect(pieces(page)).toHaveCount(0);
  await undo(page);
  // Undo takes the rectangle back now.
  await expect(pieces(page)).toHaveCount(0);
  expect(await selectedNow(page)).toBeUndefined();
});

test('three keys past forty points: the edit before them', async ({ page }) => {
  await small(page);
  await call(page, 'add_layer', {
    photoId: null,
    toolId: 'layer:shape',
    values: {
      placement: { x: 0.8, y: 0.8, width: 0.1, height: 0.1, rotation: 0 },
    },
    layerId: null,
  });
  await take(page, 'Shift+L');
  const round = Array.from({ length: 40 }, (_, i): XY => {
    const turn = (i / 40) * Math.PI * 2;
    return [
      Math.round(300 + 120 * Math.cos(turn)),
      Math.round(200 + 120 * Math.sin(turn)),
    ];
  });
  await points(page, ...round);
  await expect(pieces(page)).toHaveAttribute('data-pieces', '40');
  await page.keyboard.press('Enter');
  await undo(page);
  await expect(pieces(page)).toHaveAttribute('data-pieces', '40');
  await page.keyboard.press('Escape');
  await undo(page);
  const { data } = {
    data: await call(page, 'get_photo', { photoId: null, detail: null }),
  };
  expect(data.layers).toEqual([]);
  expect(data.area).toBeUndefined();
});

test('two shapes together, apart, crossed: the masks of the four ways, and none left lets it go', async ({
  page,
}) => {
  await small(page);
  await take(page, 'm');
  const change = (id: string) => page.locator(`[data-change="${id}"]`).click();
  const [a, b] = [
    [await at(page, 100, 100), await at(page, 299, 199)],
    [await at(page, 200, 150), await at(page, 399, 249)],
  ];
  const places: XY[] = [
    [150, 120],
    [250, 170],
    [350, 230],
    [500, 300],
  ];
  for (const [how, values, all] of [
    ['add', [255, 255, 255, 0], 200 * 100 * 2 - 100 * 50],
    ['subtract', [255, 0, 0, 0], 200 * 100 - 100 * 50],
    ['intersect', [0, 255, 0, 0], 100 * 50],
  ] as const) {
    await page.keyboard.press(`${MOD}+d`);
    await change('replace');
    await pull(page, a);
    await change(how);
    await pull(page, b);
    const mask = await maskOf(page, places);
    expect(mask?.values, how).toEqual(values);
    expect(mask?.all, how).toBe(all);
    expect(mask?.between, how).toBe(0);
  }
  // By the keys: ⇧ and ⌥ held together cross.
  await page.keyboard.press(`${MOD}+d`);
  await change('replace');
  await pull(page, a);
  await page.keyboard.down('Shift');
  await page.keyboard.down('Alt');
  await expect(page.locator('[data-change="intersect"]')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  const cursor = () =>
    areaStage(page).evaluate((stage) => getComputedStyle(stage).cursor);
  const crossing = await cursor();
  await pull(page, b);
  await page.keyboard.up('Alt');
  await page.keyboard.up('Shift');
  expect((await maskOf(page))?.all).toBe(100 * 50);
  expect(await cursor()).not.toBe(crossing);

  // None left: let go of, said once, and one Undo brings back what there was.
  const said = page
    .locator('[data-slot="toast"]')
    .filter({ hasText: 'Nothing is selected' });
  await take(page, 'Shift+M');
  await page.keyboard.press(`${MOD}+d`);
  await pull(page, a);
  const ellipse = await maskOf(page);
  await change('subtract');
  await pull(page, a);
  await expect(said).toHaveCount(1);
  expect(await selectedNow(page)).toBeUndefined();
  await undo(page);
  expect((await maskOf(page))?.digest).toBe(ellipse?.digest);
  await change('replace');
  await page.keyboard.press(`${MOD}+a`);
  await expect(title(page)).toHaveText('Selection · Everything');
  await page.keyboard.press(`Shift+${MOD}+i`);
  await expect(title(page)).toHaveText('Ellipse');
  await undo(page);
  await expect(title(page)).toHaveText('Selection · Everything');
  // Off the photo alone.
  await pull(page, [await at(page, -80, 100), await at(page, -20, 200)]);
  await expect(title(page)).toHaveText('Ellipse');
  await undo(page);
  await expect(title(page)).toHaveText('Selection · Everything');
});

test('a drag on what is selected, or the arrows, move its edge alone, one undo each', async ({
  page,
}) => {
  await small(page);
  const layer = (await call(page, 'add_layer', {
    photoId: null,
    toolId: 'layer:shape',
    values: {
      placement: { x: 0.5, y: 0.5, width: 0.1, height: 0.1, rotation: 0 },
    },
    layerId: null,
  })) as { stepId: string };
  await call(page, 'select', { photoId: null, id: layer.stepId, same: null });
  const layers = async () =>
    JSON.stringify(
      (await call(page, 'get_photo', { photoId: null, detail: 'layers' }))
        .layers,
    );
  const before = await layers();
  await take(page, 'm');
  await pull(page, [await at(page, 100, 100), await at(page, 199, 149)]);
  // At once, before its mask is there.
  await pull(page, [await at(page, 150, 120), await at(page, 180, 140)]);
  expect((await maskOf(page))?.box).toEqual([130, 120, 100, 50]);
  for (let i = 0; i < 20; i++) await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Shift+ArrowUp');
  expect((await maskOf(page))?.box).toEqual([150, 110, 100, 50]);
  await undo(page);
  expect((await maskOf(page))?.box).toEqual([130, 120, 100, 50]);
  await undo(page);
  expect((await maskOf(page))?.box).toEqual([100, 100, 100, 50]);
  expect(await layers()).toBe(before);

  // An agent's color, softened, all but it: moved whole, off the photo and back.
  await selectArea(page, {
    kind: 'color',
    xy: [0.52, 0.52],
    tolerance: 10,
  });
  await call(page, 'selection', {
    photoId: null,
    action: 'feather',
    ids: null,
    amount: 1,
    color: null,
    refine: null,
  });
  const soft = await maskOf(page);
  await edgeThere(page);
  await expect(title(page)).toHaveText('Selection · Color');
  await pull(page, [await at(page, 330, 220), await at(page, 30, 220)]);
  const pushed = await maskOf(page);
  expect(pushed?.box?.[0]).toBe((soft?.box?.[0] ?? 0) - 300);
  await edgeThere(page);
  await pull(page, [await at(page, 30, 220), await at(page, -300, 220)]);
  await expect(page.locator('[data-area-size]')).toContainText(
    'No pixel of the photo is in it',
  );
  for (let i = 0; i < 63; i++) await page.keyboard.press('Shift+ArrowRight');
  expect((await maskOf(page))?.digest).toBe(soft?.digest);
});

test('off, the edge is hard: each pixel in or out, moved too, and in a layer’s mask', async ({
  page,
}) => {
  await small(page);
  await take(page, 'Shift+M');
  const smooth = ui(page).column.getByRole('switch', { name: 'Smooth edge' });
  await pull(page, [await at(page, 100, 100), await at(page, 219, 179)]);
  expect((await maskOf(page))?.between).toBeGreaterThan(20);
  await smooth.click();
  await pull(page, [await at(page, 300, 100), await at(page, 419, 179)]);
  expect((await maskOf(page))?.between).toBe(0);
  await expect
    .poll(async () => (await selectedNow(page))?.shapes)
    .toBe('ellipse (no antialias)');
  await page.keyboard.press('ArrowDown');
  expect((await maskOf(page))?.between).toBe(0);
  await take(page, 'l');
  await pull(page, [
    await at(page, 100, 220),
    await at(page, 210, 250),
    await at(page, 130, 350),
  ]);
  expect((await maskOf(page))?.between).toBe(0);
  // A rectangle has no edge to smooth.
  await take(page, 'm');
  await expect(smooth).toBeDisabled();
});

test('by the keyboard alone: a rectangle, one more, a polygon, a push, all but it, none', async ({
  page,
}) => {
  await small(page);
  await page.keyboard.press('m');
  await expect(areaStage(page)).toBeFocused();
  const cross = page.locator('[data-area-cross]');
  const said = page.locator('[data-selection-said]');
  const go = async (key: string, times: number) => {
    for (let i = 0; i < times; i++) await page.keyboard.press(key);
  };
  await page.keyboard.press('Enter');
  await expect(cross).toBeVisible();
  await page.keyboard.press('Enter');
  await go('ArrowRight', 12);
  await go('Shift+ArrowDown', 2);
  await page.keyboard.press('Enter');
  expect((await maskOf(page))?.box).toEqual([300, 200, 13, 41]);
  await expect(said).toHaveText('Selection · Rectangle, 13 × 41 pixels');

  // Added to, by the button, and back to the photo.
  await page.locator('[data-change="add"]').focus();
  await page.keyboard.press('Enter');
  await areaStage(page).focus();
  await go('Shift+ArrowRight', 4);
  await page.keyboard.press('Enter');
  await go('ArrowRight', 9);
  await page.keyboard.press('Enter');
  expect((await maskOf(page))?.all).toBe(13 * 41 + 10);
  await expect(said).toHaveText(/^Selection, /);

  // The cross goes with Escape; the arrows push what is selected then.
  await page.keyboard.press('Escape');
  await expect(cross).toHaveCount(0);
  await expect(areaStage(page)).toBeVisible();
  await go('ArrowLeft', 3);
  expect((await maskOf(page))?.box?.[0]).toBe(297);

  // A polygon: a corner each, and the last place again closes it.
  await page.locator('[data-change="replace"]').focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Shift+L');
  await expect(areaStage(page)).toBeFocused();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await go('Shift+ArrowRight', 3);
  await page.keyboard.press('Enter');
  await go('Shift+ArrowDown', 3);
  await page.keyboard.press('Enter');
  await expect(pieces(page)).toHaveAttribute('data-pieces', '3');
  await page.keyboard.press('Enter');
  await expect(pieces(page)).toHaveCount(0);
  await expect(said).toHaveText(/^Selection · Lasso, /);
  await page.keyboard.press('Escape');
  await page.keyboard.press(`Shift+${MOD}+i`);
  await expect(said).toHaveText('Selection, 600 × 400 pixels');
  await page.keyboard.press(`${MOD}+d`);
  await expect(said).toHaveText('Nothing is selected');
});

test('Escape lets go of what is drawn, the points, the tool and the layer, never of what is selected; Delete takes no layer', async ({
  page,
}) => {
  await small(page);
  const layer = (await call(page, 'add_layer', {
    photoId: null,
    toolId: 'layer:text',
    values: { text: 'Hello' },
    layerId: null,
  })) as { stepId: string };
  await call(page, 'select', { photoId: null, id: layer.stepId, same: null });
  const count = async () =>
    (
      (await call(page, 'get_photo', { photoId: null, detail: null }))
        .layers as unknown[]
    ).length;
  await take(page, 'Shift+L');
  // The layer selected isn't what the tool is about.
  await expect(title(page)).toHaveText('Polygon');
  await points(page, [100, 100], [200, 100]);
  for (let i = 0; i < 4; i++) await page.keyboard.press('Backspace');
  await expect(pieces(page)).toHaveCount(0);
  await page.keyboard.press('Delete');
  expect(await count()).toBe(1);

  await take(page, 'm');
  await pull(page, [await at(page, 100, 100), await at(page, 199, 199)]);
  const drawn = await maskOf(page);
  await pull(page, [await at(page, 300, 100), await at(page, 399, 199)], {
    hold: true,
  });
  // An agent's edit meanwhile is kept.
  await call(page, 'set_hidden', {
    photoId: null,
    id: layer.stepId,
    hidden: true,
  });
  await page.keyboard.press('Escape');
  await page.mouse.up();
  expect((await maskOf(page))?.digest).toBe(drawn?.digest);
  await expect(areaStage(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(areaStage(page)).toHaveCount(0);
  await expect(title(page)).toHaveText('Selection · Rectangle');
  await page.keyboard.press('Delete');
  expect(await count()).toBe(1);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(title(page)).toHaveText('Selection · Rectangle');
  expect((await maskOf(page))?.digest).toBe(drawn?.digest);
});

test('⌘A in a text field is the text’s; outside it, the photo’s', async ({
  page,
}) => {
  await small(page);
  await take(page, 'm');
  const width = ui(page).column.getByRole('combobox', { name: 'Its shape' });
  await width.selectOption({ label: 'Ratio' });
  const field = ui(page).column.getByRole('spinbutton', {
    name: 'Width',
    exact: true,
  });
  await field.fill('123');
  await field.press(`${MOD}+a`);
  await page.keyboard.type('4');
  await expect(field).toHaveValue('4');
  expect(await selectedNow(page)).toBeUndefined();
  await areaStage(page).focus();
  await page.keyboard.press(`${MOD}+a`);
  await expect(title(page)).toHaveText('Selection · Everything');
  await page.keyboard.press(`${MOD}+a`);
  await undo(page);
  await expect(title(page)).toHaveText('Rectangle');
});

for (const korean of [false, true]) {
  test(`the options and what is selected fit every window, and nothing under them moves with the tool or the way: ${korean ? 'Korean' : 'English'}`, async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await start(page, korean ? '/ko' : '/');
    await blank(page, 600, 400);
    await expect(ui(page).stage).toBeVisible();
    await selectArea(page, { kind: 'rect', xy: [0.2, 0.2, 0.4, 0.4] });
    await take(page, 'm');
    for (const [width, height, own] of [
      [1024, 768, 280],
      [1280, 800, 480],
      [820, 1180, null],
      [390, 844, null],
    ] as const) {
      await page.setViewportSize({ width, height });
      const phone = width < 640;
      if (own) {
        // As wide as it is dragged.
        const edge = ui(page).column.getByRole('separator').first();
        await edge.focus();
        for (let i = 0; i < 60; i++) {
          await page.keyboard.press(own === 280 ? 'ArrowRight' : 'ArrowLeft');
        }
        await expect
          .poll(async () => (await ui(page).column.boundingBox())?.width)
          .toBeCloseTo(own, -1);
      }
      if (phone) {
        await ui(page)
          .editor.getByRole('button', { name: korean ? '옵션' : 'Options' })
          .click();
      }
      await settle(page);
      const { column } = ui(page);
      const under = () =>
        column.locator('[data-area-size]').evaluate((part) => {
          const { top, left, width } = part.getBoundingClientRect();
          return { top, left, width };
        });
      const photo = await photoBox(page);
      const place = await under();
      const drawn = column
        .getByRole('toolbar', {
          name: korean ? '그려서 고르기' : 'Draw what to select',
        })
        .getByRole('button');
      await expect(drawn).toHaveCount(6);
      for (let i = 0; i < 6; i++) {
        await drawn.nth(i).click();
        await settle(page);
        expect(await under(), `tool ${i} at ${width}`).toEqual(place);
        expect(await photoBox(page)).toEqual(photo);
        await expectNoCutText(page, `tool ${i} at ${width}`);
        await expectNoHorizontalOverflow(page);
      }
      // The brush has ways of its own.
      await drawn.first().click();
      for (const change of ['add', 'subtract', 'intersect', 'replace']) {
        await column.locator(`[data-change="${change}"]`).click();
        expect(await under(), change).toEqual(place);
        expect(await photoBox(page)).toEqual(photo);
      }
      expect(await wrappedLabels(page)).toEqual([]);
      if (phone) await page.keyboard.press('Escape');
    }
  });
}
