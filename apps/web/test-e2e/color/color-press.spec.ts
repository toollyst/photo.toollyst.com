import type { Page } from '@playwright/test';
import {
  addLayer,
  call,
  newCanvas,
  openImage,
  type Point,
  refused,
} from '../engine/agent';
import { CARD, roomPhoto, valuesOf } from '../engine/develop';
import { expect, pixelPng, settle, test, ui } from '../fixtures';
import { shownOnCrop } from '../photo/crop';
import { largeScene } from '../screens/add-sheet';
import { onPhoto, openGroup, put } from '../screens/column';
import {
  between,
  documentOf,
  dragUp,
  FIELDS,
  fields,
  holdFrames,
  hueOf,
  lateFrames,
  pickPoint,
  pointDropper,
  pointsOf,
  pull,
  reachButton,
  reachOf,
  takePull,
} from './color';
import { dropper, fill, open, pickAt, undoOnce } from './develop';
import { rests, shownAt, watchCounts } from './histogram';
import { picker, pointsIn, takePicker } from './levels-curves';

/*
 * What a press on the photo reads (docs/build/items/S-12.md, "넘겨받은
 * 것"): at once from the picture the window has, as soon as it is drawn
 * while it isn't here, and nothing where there is no photo under the layers;
 * and White balance's frame, over what it makes.
 */

const lookAtPhoto = (page: Page) =>
  call(page, 'select', { photoId: null, id: 'source', same: null });

test.describe('pressed as soon as the tool is taken, its picture still on its way', () => {
  /** The three tools that read a color there: how each is taken and what it leaves. */
  const TOOLS = {
    'a color dragged': {
      group: 'Color mixer',
      take: takePull,
      stage: pull,
      after: async (page: Page) =>
        (await valuesOf(page, 'layer:mixer'))?.blueSaturation,
      made: 30,
      still: undefined,
    },
    'a tone dragged': {
      group: 'Curves',
      take: takePicker,
      stage: picker,
      after: async (page: Page) => {
        const [, point] = await pointsIn(page);
        return point[1] - point[0];
      },
      made: 30,
      still: 0,
    },
  } as const;

  test.beforeEach(async ({ page }) => {
    await lateFrames(page);
    await page.goto('/');
    await open(page, fields());
    // The curve's and the mixer's picture is the photo's own, moved: not here yet.
    await fill(page, 'Contrast', 5);
    await settle(page);
  });

  for (const [name, tool] of Object.entries(TOOLS)) {
    test(`${name} is what was pressed, one undo; let go before, called off before`, async ({
      page,
    }) => {
      await openGroup(page, tool.group);
      const before = await documentOf(page);
      const taken = async () => {
        await holdFrames(page, 700);
        await tool.take(page);
      };
      // Held down: the drag goes on from where it was pressed.
      await taken();
      await dragUp(page, FIELDS.blue.at, 30, { release: false });
      await expect(tool.stage(page)).toHaveCSS('cursor', 'progress');
      expect(await documentOf(page)).toBe(before);
      await expect.poll(() => tool.after(page)).toBe(tool.made);
      await expect(tool.stage(page)).toHaveCSS('cursor', 'ns-resize');
      await page.mouse.up();
      await undoOnce(page);
      await expect.poll(() => documentOf(page)).toBe(before);
      await page.keyboard.press('Escape');

      // Let go before the color is here: made all the same, once.
      await taken();
      await dragUp(page, FIELDS.blue.at, 30);
      expect(await documentOf(page)).toBe(before);
      await expect.poll(() => tool.after(page)).toBe(tool.made);
      await undoOnce(page);
      await expect.poll(() => documentOf(page)).toBe(before);
      await page.keyboard.press('Escape');

      // Escape before it is here: nothing, now or when it comes.
      await taken();
      await dragUp(page, FIELDS.blue.at, 30, { release: false });
      await page.keyboard.press('Escape');
      await page.mouse.up();
      await expect(tool.stage(page)).toHaveCSS('cursor', 'ns-resize');
      await holdFrames(page, 0);
      await page.waitForTimeout(900);
      expect(await documentOf(page)).toBe(before);
    });
  }

  test('a color picked is the one pressed, once; Escape before it is here picks none', async ({
    page,
  }) => {
    await openGroup(page, 'Point color');
    await holdFrames(page, 700);
    await pickPoint(page, FIELDS.green.at);
    await expect(pointDropper(page)).toHaveCSS('cursor', 'progress');
    await expect.poll(async () => (await pointsOf(page)).length).toBe(1);
    await expect(pointDropper(page)).toHaveCount(0);
    const [{ values }] = await pointsOf(page);
    await undoOnce(page);
    await expect.poll(async () => (await pointsOf(page)).length).toBe(0);
    await holdFrames(page, 0);
    // The same color as when it is there already.
    await settle(page);
    await pickPoint(page, FIELDS.green.at);
    await expect.poll(async () => (await pointsOf(page)).length).toBe(1);
    expect((await pointsOf(page))[0].values).toEqual(values);
    await undoOnce(page);

    await holdFrames(page, 700);
    await pickPoint(page, FIELDS.green.at);
    await page.keyboard.press('Escape');
    await expect(pointDropper(page)).toHaveCount(0);
    await page.waitForTimeout(900);
    expect(await pointsOf(page)).toEqual([]);
  });
});

test.describe('on layers an agent puts on all at once, each in the middle of drawing the last', () => {
  /** Puts the layers on in one script, and waits until they are drawn. */
  const putAll = async (page: Page, layers: Record<string, object>) => {
    // Small enough to go without a preview, large enough to take a while.
    await open(page, fields('fields.png', 540));
    await call(page, 'run', {
      code: Object.entries(layers)
        .map(
          ([kind, values]) =>
            `await photo.addLayer(${JSON.stringify({ toolId: `layer:${kind}`, values })});`,
        )
        .join('\n'),
      timeoutSeconds: null,
    });
    await lookAtPhoto(page);
    await rests(page);
  };
  const UNDER = { adjust: { contrast: 5 }, tone: { shadows: 10 } };
  const GRADED = { shadowsHue: 200, shadowsSaturation: 20 };

  test.beforeEach(async ({ page }) => {
    await watchCounts(page);
    await page.goto('/');
  });

  test('a color is dragged, and where it reaches shows', async ({ page }) => {
    await putAll(page, {
      ...UNDER,
      mixer: { redHue: 1 },
      'color-grading': GRADED,
    });
    await openGroup(page, 'Color mixer');
    await takePull(page);
    await dragUp(page, FIELDS.blue.at, 30);
    await expect
      .poll(async () => (await valuesOf(page, 'layer:mixer'))?.blueSaturation)
      .toBe(30);
    await page.keyboard.press('Escape');
    await reachButton(page).click();
    await expect(reachOf(page)).toBeVisible();
  });

  test('a color is picked', async ({ page }) => {
    await putAll(page, { ...UNDER, 'color-grading': GRADED });
    await pickPoint(page, FIELDS.green.at);
    await expect.poll(async () => (await pointsOf(page)).length).toBe(1);
  });

  test('a tone is dragged', async ({ page }) => {
    await putAll(page, {
      ...UNDER,
      curve: {},
      vignette: { amount: -20 },
    });
    await openGroup(page, 'Curves');
    await takePicker(page);
    await dragUp(page, FIELDS.blue.at, 30);
    await expect.poll(async () => (await pointsIn(page)).length).toBe(3);
  });
});

test('on 24 MP a second drag follows the hand while the first is still calculated at full size', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.goto('/');
  await open(page, await largeScene(page));
  await settle(page);
  /** Whether the photo is being calculated, and what the values say, as each move is made. */
  const watch = () =>
    page.evaluate(
      () =>
        [...document.querySelectorAll('[data-stage][aria-busy="true"]')]
          .length > 0 || !!document.querySelector('[aria-busy="true"]'),
    );
  const place: Point = [0.33, 0.8];
  await openGroup(page, 'Color mixer');
  await takePull(page);
  await dragUp(page, place, -25);
  const first = await valuesOf(page, 'layer:mixer');
  expect(first).toBeTruthy();
  // At once again: the picture that comes in is the same one.
  expect(await watch()).toBe(true);
  await dragUp(page, place, -15, { release: false });
  const second = await valuesOf(page, 'layer:mixer');
  expect(await watch()).toBe(true);
  expect(second).not.toEqual(first);
  await page.mouse.up();
  await page.keyboard.press('Escape');

  await openGroup(page, 'Curves');
  await settle(page);
  await takePicker(page);
  await dragUp(page, place, -20);
  // The first press of the tool can wait for its picture to be read.
  await expect.poll(async () => (await pointsIn(page)).length).toBe(3);
  expect(await watch()).toBe(true);
  const [, point] = await pointsIn(page);
  await dragUp(page, place, -20, { release: false });
  expect((await pointsIn(page))[1][1]).toBeLessThan(point[1] - 10);
  expect(await watch()).toBe(true);
  await page.mouse.up();
});

test('on a canvas with no photo under it nothing is read: the droppers and an agent’s say so', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await page.goto('/');
  const room = await openImage(page, roomPhoto());
  await newCanvas(page, 400, 300, '#d0b080');
  await addLayer(page, 'layer:image', {
    photos: [room],
    placement: { x: 0.1, y: 0.1, width: 0.8, height: 0.8, rotation: 0 },
  });
  await lookAtPhoto(page);
  await settle(page);
  const before = await documentOf(page);
  const said = page.getByText('There is no photo under what you see');
  const goes = async () => {
    await expect(said).toBeVisible();
    await page
      .getByRole('button', { name: /^(Close|Dismiss)/ })
      .first()
      .click()
      .catch(() => {});
    expect(await documentOf(page)).toBe(before);
  };
  await openGroup(page, 'Color');
  await page.keyboard.press('w');
  await expect(dropper(page)).toBeVisible();
  await pickAt(page, [0.5, 0.5]);
  await goes();
  await page.keyboard.press('Escape');
  expect(
    await refused(page, 'pick_white_balance', {
      photoId: null,
      at: { x: 0.5, y: 0.5 },
    }),
  ).toContain('no photo under the layers');

  await openGroup(page, 'Color mixer');
  await takePull(page);
  await dragUp(page, [0.5, 0.5], 30);
  await expect(page.getByText(/add Color mixer over it/)).toBeVisible();
  expect(await documentOf(page)).toBe(before);
  await page.keyboard.press('Escape');
  await pickPoint(page, [0.5, 0.5]);
  await expect(page.getByText(/add Point color over it/)).toBeVisible();
  expect(await documentOf(page)).toBe(before);
});

test('White balance’s frame is over what it makes: what is in it turns gray under the hand', async ({
  page,
}) => {
  await watchCounts(page);
  await page.goto('/');
  // A gray card in warm light, on a scene as warm.
  await open(page, {
    name: 'card.png',
    mimeType: 'image/png',
    buffer: pixelPng(300, 200, (x, y) =>
      x >= 180 && x < 270 && y >= 60 && y < 140
        ? CARD
        : [90 + (x % 60), 40 + (y % 50), 20],
    ),
  });
  await put(page, 'layer:balance', {
    area: { x: 0.05, y: 0.35, width: 0.2, height: 0.3 },
  });
  await rests(page);
  const card: Point = [0.75, 0.5];
  const cast = async () => {
    const [[r, , b]] = await shownAt(page, [[card[0], card[1] + 0.17]]);
    return Math.abs(r - b);
  };
  expect(await cast()).toBeGreaterThan(12);
  const frame = ui(page).stage;
  await expect(frame).toBeVisible();
  const from = await onPhoto(page, 0.15, 0.5);
  const to = await onPhoto(page, 0.75, 0.5);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 8 });
  await page.mouse.up();
  await expect
    .poll(async () => {
      const area = (await valuesOf(page, 'layer:balance'))?.area as
        | { x: number }
        | undefined;
      return Math.abs((area?.x ?? 0) - 0.65);
    })
    .toBeLessThan(0.02);
  // Still selected: the photo shown is the corrected one.
  await expect.poll(cast).toBeLessThanOrEqual(3);
});

test('a crop’s frame stays over the whole photo it cuts, as it is developed', async ({
  page,
}) => {
  await page.goto('/');
  await open(page, fields());
  await put(page, 'layer:crop', {
    area: { x: 0.4, y: 0, width: 0.6, height: 0.8 },
  });
  await put(page, 'layer:mixer', { greenSaturation: -100 });
  await lookAtPhoto(page);
  await settle(page);
  // Cut, and its green gone.
  const cut: Point = [(FIELDS.green.at[0] - 0.4) / 0.6, 0.75 / 0.8];
  await expect
    .poll(async () => {
      const [[r, g, b]] = await shownAt(page, [cut]);
      return Math.max(r, g, b) - Math.min(r, g, b);
    })
    .toBeLessThan(12);
  await page.keyboard.press('c');
  await expect(page.locator('[data-whole="drawn"]')).toBeVisible();
  await settle(page);
  // Under the frame, and where it cut: all of the photo, its green gone too.
  for (const y of [0.7, 0.92]) {
    await expect
      .poll(async () => {
        const [[r, g, b]] = await shownOnCrop(page, [[FIELDS.green.at[0], y]]);
        return Math.max(r, g, b) - Math.min(r, g, b);
      })
      .toBeLessThan(12);
  }
  const [blue] = await shownOnCrop(page, [[FIELDS.blue.at[0], 0.3]]);
  expect(between(hueOf(blue), 240)).toBeLessThan(5);
});
