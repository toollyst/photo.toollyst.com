import type { Page } from '@playwright/test';
import {
  FRUIT,
  fruitPhoto,
  overlap,
  ring,
  rubOver,
  rubs,
  takeBrush,
} from '../brush/brushed';
import { addLayer, call, openImage, start } from '../engine/agent';
import { openFromDisk } from '../engine/files/on-disk';
import { standInDownloads } from '../files/found-downloads';
import { expect, settle, test, ui } from '../fixtures';
import { openHistory } from '../layers/history';
import {
  addPart,
  keepHeldMask,
  keepMask,
  maskInHand,
  masksApart,
  partNames,
  parts,
  rested,
  takeMask,
} from '../masks/mask';
import { THINGS } from '../things';
import { onScreen, pull, title, undoOn, type XY } from './area-draw';
import { openAgain } from './area-work';
import {
  areaTool,
  expectTitle,
  modelsCard,
  openThings,
  paintedOn,
  press,
  readThere,
  THINGS_SIZE,
  takeFinder,
} from './find';
import { edgeThere, maskOf, selectArea, selectedNow } from './selection';

/*
 * What the brushes that select go on to (docs/build/items/S-25.md): a
 * layer's mask, things found by the model under a stroke, and the photo
 * cropped, turned and opened again.
 */

const undo = (page: Page) => page.keyboard.press('ControlOrMeta+z');

const ON = {
  shirt: [
    [130, 190],
    [170, 220],
  ],
  ball: [
    [420, 270],
    [460, 290],
  ],
  box: [
    [470, 90],
    [510, 110],
  ],
} as const satisfies Record<string, XY[]>;

const rubThings = (page: Page, points: readonly XY[], alt = false) =>
  rubOver(page, points, { alt, size: THINGS_SIZE });

const drags = (page: Page, how: 'Box' | 'Paint') =>
  ui(page).column.getByRole('button', { name: how, exact: true });

const boxOf = async (page: Page) => (await maskOf(page))?.box;

/** A thing's edges, to a pixel: the stand-in answers in cells. */
const near = (box: readonly number[], by = 3) =>
  box.map((value) => ({
    asymmetricMatch: (other: number) => Math.abs(other - value) <= by,
  }));

/** How much of what is in either of two kept masks is in both. */
const sameShare = (page: Page, a: string, b: string) =>
  page.evaluate(
    ([a, b]) => {
      const { __masks: kept } = window as unknown as {
        __masks: Record<string, Uint8Array>;
      };
      if (kept[a].length !== kept[b].length) return 0;
      let [both, either] = [0, 0];
      kept[a].forEach((value, p) => {
        const [is, other] = [value >= 128, kept[b][p] >= 128];
        if (is && other) both++;
        if (is || other) either++;
      });
      return both / either;
    },
    [a, b],
  );

test.describe('on a mask', () => {
  /** What the stroke did is in the mask. */
  const done = async (page: Page) => {
    await expect(paintedOn(page)).toHaveAttribute('data-painted', 'none');
    await rested(page);
  };

  test('strokes go in the mask of the layer, a part for those that add and one for those that take away', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await openThings(page);
    await addLayer(page, 'layer:fill', { color: '#000000' });
    await rested(page);
    await takeMask(page);
    await addPart(page, 'quick-selection');
    await expect(rubs(page, 'add')).toHaveAttribute('aria-pressed', 'true');
    await readThere(page);
    await rubThings(page, ON.ball);
    await done(page);
    // Still in hand, for the next stroke: in the same part.
    await expect(ring(page)).toHaveText('+');
    await rubThings(page, ON.box);
    await done(page);
    // Put down, the mask and its parts are there.
    await page.keyboard.press('Escape');
    await expect(maskInHand(page)).toBeVisible();
    expect(await partNames(page)).toEqual(['Quick selection']);
    await addPart(page, 'quick-selection', 'subtract');
    await expect(rubs(page, 'take')).toHaveAttribute('aria-pressed', 'true');
    await expect(ring(page)).toHaveText('−');
    await readThere(page);
    await rubThings(page, ON.box);
    await done(page);
    // The selection is none of it.
    expect(await selectedNow(page)).toBeUndefined();
    await page.keyboard.press('Escape');
    expect(await partNames(page)).toHaveLength(2);
    await keepHeldMask(page, 'mask');
    await selectArea(page, {
      kind: 'ellipse',
      xy: [380 / 600, 220 / 400, 120 / 600, 120 / 400],
    });
    await keepMask(page, 'ball');
    const off = await masksApart(page, 'ball', 'mask');
    expect(off.sum).toBeGreaterThan(11_000);
    await expect
      .poll(async () => (await boxOf(page))?.[2])
      .toBeGreaterThan(100);
    expect(await boxOf(page)).toEqual(near(THINGS.ball.part, 2));
  });

  test('each stroke is an undo of its own, by its name', async ({ page }) => {
    await openThings(page);
    await addLayer(page, 'layer:fill', { color: '#000000' });
    await rested(page);
    await takeMask(page);
    await addPart(page, 'quick-selection');
    await readThere(page);
    await rubThings(page, ON.ball);
    await done(page);
    await rubThings(page, ON.box, true);
    await done(page);
    await page.keyboard.press('Escape');
    await expect(parts(page)).toHaveCount(2);
    await undo(page);
    await expect(parts(page)).toHaveCount(1);
    await undo(page);
    await expect(parts(page)).toHaveCount(0);
  });
});

test.describe('things painted over with the object tool', () => {
  test('the thing under a stroke, one more, and one taken away', async ({
    page,
  }) => {
    const { runs } = await openThings(page);
    await takeFinder(page, 'select-object');
    await expect(drags(page, 'Box')).toHaveAttribute('aria-pressed', 'true');
    await drags(page, 'Paint').click();
    await readThere(page);
    await rubThings(page, ON.shirt);
    await expectTitle(page, 'Object');
    await edgeThere(page);
    expect(await boxOf(page)).toEqual(near(THINGS.shirt.part));
    const shirt = (await maskOf(page))?.digest;
    await rubThings(page, ON.ball);
    await expect
      .poll(async () => (await boxOf(page))?.[2])
      .toBeGreaterThan(390);
    await edgeThere(page);
    expect(await boxOf(page)).toEqual(near([100, 160, 400, 180]));
    await expect(undoOn(page)).toBeEnabled();
    await rubThings(page, ON.ball, true);
    await expect.poll(async () => (await boxOf(page))?.[2]).toBeLessThan(110);
    await edgeThere(page);
    expect((await maskOf(page))?.digest).toBe(shirt);
    // The photo was looked at once for all of them.
    expect(runs.encoder).toBe(1);
    await undo(page);
    await undo(page);
    await undo(page);
    expect(await selectedNow(page)).toBeUndefined();

    // A press and a box are as they were.
    await drags(page, 'Box').click();
    await press(page, THINGS.ball.at);
    await expectTitle(page, 'Object');
    await edgeThere(page);
    expect(await boxOf(page)).toEqual(near(THINGS.ball.part));
    await undo(page);
    await pull(page, [
      await onScreen(page, THINGS_SIZE, [430, 40]),
      await onScreen(page, THINGS_SIZE, [560, 150]),
    ]);
    await expectTitle(page, 'Object');
    await edgeThere(page);
    expect(await boxOf(page)).toEqual(near(THINGS.box.part));
  });

  test('strokes painted while one is looked for come after it, in their turn', async ({
    page,
  }) => {
    await openThings(page, { hold: { decoder: 600 } });
    await takeFinder(page, 'select-object');
    await drags(page, 'Paint').click();
    await readThere(page);
    await rubThings(page, ON.shirt);
    await rubThings(page, ON.ball);
    await rubThings(page, ON.box);
    await expect
      .poll(async () => (await boxOf(page))?.[3], { timeout: 15_000 })
      .toBeGreaterThan(270);
    await edgeThere(page);
    expect(await boxOf(page)).toEqual(near([100, 60, 440, 280], 5));
    await undo(page);
    await edgeThere(page);
    expect(await boxOf(page)).toEqual(near([100, 160, 400, 180]));
  });

  test('with its model not here it is asked for, and the stroke goes on once it came', async ({
    page,
  }) => {
    const downloads = await standInDownloads(page);
    await openThings(page, { items: [] });
    // The other brush needs none.
    await takeBrush(page);
    await rubThings(page, ON.box);
    await edgeThere(page);
    expect(await boxOf(page)).toEqual(near(THINGS.box.part, 1));
    await undo(page);
    await areaTool(page, 'select-object').click();
    await drags(page, 'Paint').click();
    const card = modelsCard(page);
    await expect(card).toHaveAttribute('data-models-card', 'missing');
    await rubThings(page, ON.ball);
    expect(await selectedNow(page)).toBeUndefined();
    await card.getByRole('button', { name: 'Download' }).click();
    await downloads.come(0.5);
    await expect(card).toHaveAttribute('data-models-card', 'getting');
    await downloads.come(1);
    await expect(card).toHaveCount(0);
    await expectTitle(page, 'Object');
    await edgeThere(page);
    expect(await boxOf(page)).toEqual(near(THINGS.ball.part));
  });

  test('an agent’s strokes find the same things to the byte', async ({
    page,
  }) => {
    await openThings(page);
    await takeFinder(page, 'select-object');
    await drags(page, 'Paint').click();
    await readThere(page);
    await rubThings(page, ON.shirt);
    await expectTitle(page, 'Object');
    await rubThings(page, ON.ball);
    await expect
      .poll(async () => (await boxOf(page))?.[2])
      .toBeGreaterThan(390);
    await edgeThere(page);
    const hand = await maskOf(page);
    await selectArea(page, {
      kind: 'object',
      strokes: [ON.shirt, ON.ball].map((points) => ({
        points: points.flatMap(([x, y]) => [
          (x + 0.5) / THINGS_SIZE[0],
          (y + 0.5) / THINGS_SIZE[1],
        ]),
        size: 6,
        erase: null,
      })),
    });
    await edgeThere(page);
    expect((await maskOf(page))?.digest).toBe(hand?.digest);
  });
});

test.describe('kept', () => {
  test.use({ diskProfile: true });

  test('cropped, turned and opened again, it is on the same place of the photo', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await start(page);
    await openFromDisk(page, fruitPhoto());
    await settle(page);
    await takeBrush(page);
    await rubOver(page, [
      [860, 280],
      [940, 320],
    ]);
    await edgeThere(page);
    await rubOver(page, [
      [300, 350],
      [420, 280],
    ]);
    await edgeThere(page);
    await rubOver(
      page,
      [
        [470, 450],
        [530, 490],
      ],
      { alt: true },
    );
    await edgeThere(page);
    expect(await overlap(page, ['pear', 'lemon'], ['plum'])).toBeGreaterThan(
      0.97,
    );
    const before = await maskOf(page);
    await keepMask(page, 'before');
    await openAgain(page);
    await edgeThere(page);
    expect((await maskOf(page))?.digest).toBe(before?.digest);
    await keepMask(page, 'before');

    // A crop through the pear, and round what is left.
    const crop = { x: 0.25, y: 0.05, width: 0.7, height: 0.9 };
    await addLayer(page, 'layer:crop', { area: crop, aspect: 'free' });
    await rested(page);
    const [left, top] = [crop.x * FRUIT[0], crop.y * FRUIT[1]];
    const same = await page.evaluate(
      async ([left, top, wide]) => {
        const host = window as unknown as {
          __masks: Record<string, Uint8Array>;
          __photoE2E: {
            selectionMask(): Promise<{
              width: number;
              height: number;
              data: Uint8Array;
            }>;
          };
        };
        const { width, height, data } = await host.__photoE2E.selectionMask();
        const { before } = host.__masks;
        let [both, either] = [0, 0];
        for (let y = 0; y < height; y++) {
          for (let x = 0; x < width; x++) {
            const a = data[y * width + x] >= 128;
            const b = before[(y + top) * wide + x + left] >= 128;
            if (a && b) both++;
            if (a || b) either++;
          }
        }
        return both / either;
      },
      [left, top, FRUIT[0]],
    );
    expect(same).toBeGreaterThan(0.98);
  });
});

test('the photo tilted, it goes along: as a shape drawn round the same thing does', async ({
  page,
}) => {
  await start(page);
  await openImage(page, fruitPhoto());
  const [x, y, r] = [900, 300, 130];
  const all = {
    quick: {
      kind: 'quick',
      strokes: [
        {
          points: [860 / 1200, 280 / 800, 940 / 1200, 320 / 800],
          size: 6,
          erase: null,
        },
      ],
    },
    drawn: {
      kind: 'ellipse',
      xy: [(x - r) / 1200, (y - r) / 800, (2 * r) / 1200, (2 * r) / 800],
    },
  };
  for (const [name, area] of Object.entries(all)) {
    await selectArea(page, area);
    await keepMask(page, name);
    await addLayer(page, 'layer:transform', { angle: 7 });
    await rested(page);
    await keepMask(page, `${name} tilted`);
    await undo(page);
    await undo(page);
    await rested(page);
  }
  expect(await sameShare(page, 'quick', 'drawn')).toBeGreaterThan(0.98);
  expect(await sameShare(page, 'quick tilted', 'drawn tilted')).toBeGreaterThan(
    0.98,
  );
});

test('the history says what each stroke did, in their words', async ({
  page,
}) => {
  await openThings(page, { items: [] });
  await takeBrush(page);
  await rubThings(page, ON.ball);
  await edgeThere(page);
  await expect(title(page)).toHaveText('Selection');
  await rubThings(page, ON.box);
  await edgeThere(page);
  await rubThings(page, ON.box, true);
  await edgeThere(page);
  const history = await openHistory(page);
  await expect(history).toContainText('Add to selection');
  await expect(history).toContainText('Subtract from selection');
  await call(page, 'undo', { photoId: null, redo: false });
});
