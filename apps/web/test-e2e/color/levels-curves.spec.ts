import type { Page } from '@playwright/test';
import {
  addLayer,
  call,
  colorsAt,
  exported,
  newCanvas,
  openImage,
  type Point,
  pasteFile,
  photos,
} from '../engine/agent';
import { roomPhoto, stepsOf, valuesOf } from '../engine/develop';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  pixelPng,
  settle,
  solidPhoto,
  test,
  ui,
  wrappedLabels,
} from '../fixtures';
import { cutValues, misplaced } from '../home/settings-panels';
import { onPhoto, openGroup, openValues, put } from '../screens/column';
import { numberOf, open, panelOf, press, undoOnce } from './develop';
import { histogramOf, marksOf, rests, shownAt, watchCounts } from './histogram';
import {
  curveOf,
  dragHandle,
  graphOf,
  handleOf,
  levelsOf,
  numberIn,
  picker,
  placeOfHandle,
  pointsIn,
  pointsOf,
  showCurve,
  takePicker,
  thresholdOf,
} from './levels-curves';

/*
 * Levels, the curve and picking a tone on the photo, over the photo's own
 * values and a layer's (docs/build/items/S-11.md, "레벨과 곡선"). The
 * tablet's and the phone's are in files of their own.
 */

test.beforeEach(async ({ page }) => {
  await watchCounts(page);
  await page.goto('/');
});

const lookAtPhoto = (page: Page) =>
  call(page, 'select', { photoId: null, id: 'source', same: null });
const documentOf = async (page: Page) => JSON.stringify(await stepsOf(page));

/** Grays from 40 to 210 across: where the tones begin and end is known. */
const grays = () => ({
  name: 'grays.png',
  mimeType: 'image/png',
  buffer: pixelPng(342, 200, (x) => {
    const gray = 40 + Math.floor(x / 2);
    return [gray, gray, gray];
  }),
});

test.describe('levels', () => {
  test('are handles and numbers of one value, that stop a level apart', async ({
    page,
  }) => {
    await open(page, grays());
    await openGroup(page, 'Levels');
    // Not touched yet, the two points are there to take.
    await expect(numberIn(page, 'Black point')).toHaveValue('0');
    await expect(numberIn(page, 'White point')).toHaveValue('255');
    expect(await stepsOf(page)).toEqual([]);

    const width = (await placeOfHandle(page, 'black')).width;
    const at = async (key: string) => {
      const { x, left } = await placeOfHandle(page, key);
      return ((x - left) / width) * 255;
    };
    // Dragged: the number and the handle go with the hand, one undo.
    await dragHandle(page, 'black', 40, { up: false });
    const half = Number(await numberIn(page, 'Black point').inputValue());
    expect(Math.abs(half - 40)).toBeLessThanOrEqual(1);
    expect(Math.abs((await at('black')) - half)).toBeLessThanOrEqual(1);
    await page.mouse.up();
    expect(await valuesOf(page, 'layer:levels')).toMatchObject({
      auto: false,
      black: half,
    });
    await undoOnce(page);
    await expect.poll(() => stepsOf(page)).toEqual([]);

    // Past white, however it is moved: a level under it.
    await numberIn(page, 'White point').fill('120');
    await dragHandle(page, 'black', 200);
    await expect(numberIn(page, 'Black point')).toHaveValue('119');
    expect(Math.abs((await at('black')) - 119)).toBeLessThanOrEqual(1);
    await handleOf(page, 'black').press('ArrowRight');
    await expect(numberIn(page, 'Black point')).toHaveValue('119');
    await handleOf(page, 'black').press('Shift+ArrowLeft');
    await expect(numberIn(page, 'Black point')).toHaveValue('109');
    await numberIn(page, 'Black point').fill('130');
    await numberIn(page, 'Black point').blur();
    await expect(numberIn(page, 'Black point')).toHaveValue('119');
    await dragHandle(page, 'white', -200);
    await expect(numberIn(page, 'White point')).toHaveValue('120');

    // The midtones over the tone that becomes middle gray.
    await numberIn(page, 'Black point').fill('55');
    await numberIn(page, 'White point').fill('255');
    await numberIn(page, 'Midtones').fill('2');
    expect(Math.abs((await at('gamma')) - 105)).toBeLessThanOrEqual(1);
    await dragHandle(page, 'gamma', 50);
    const gamma = Number(await numberIn(page, 'Midtones').inputValue());
    expect(Math.abs(gamma - 1)).toBeLessThanOrEqual(0.03);

    // The output's two pass each other, and are put back together.
    await dragHandle(page, 'outputBlack', 200);
    await dragHandle(page, 'outputWhite', -200);
    expect(await valuesOf(page, 'layer:levels')).toMatchObject({
      outputBlack: 200,
      outputWhite: 55,
    });
    await levelsOf(page)
      .getByRole('button', { name: 'Reset output levels' })
      .click();
    await expect(numberIn(page, 'Output black')).toHaveValue('0');
    await expect(numberIn(page, 'Output white')).toHaveValue('255');
  });

  test('a drag is put back by Escape', async ({ page }) => {
    await open(page, grays());
    await openGroup(page, 'Levels');
    await dragHandle(page, 'white', -60, { up: false });
    await expect(numberIn(page, 'White point')).not.toHaveValue('255');
    await page.keyboard.press('Escape');
    await page.mouse.up();
    await expect(numberIn(page, 'White point')).toHaveValue('255');
    expect(await stepsOf(page)).toEqual([]);
  });

  test('Auto moves the two points to where the tones begin and end; an agent’s Automatic is seen, and turned off', async ({
    page,
  }) => {
    await open(page, grays());
    await openGroup(page, 'Levels');
    await rests(page);
    const auto = levelsOf(page).getByRole('button', { name: 'Auto levels' });
    await auto.click();
    // Half a percent of 171 even grays from 40 is the first of them.
    await expect(numberIn(page, 'Black point')).toHaveValue('40');
    await expect(numberIn(page, 'White point')).toHaveValue('210');
    expect(await valuesOf(page, 'layer:levels')).toMatchObject({
      auto: false,
    });
    await undoOnce(page);
    await expect.poll(() => stepsOf(page)).toEqual([]);

    await addLayer(page, 'layer:levels', {});
    await lookAtPhoto(page);
    const live = levelsOf(page).getByRole('switch', { name: 'Automatic' });
    await expect(live).toBeChecked();
    await expect(handleOf(page, 'black')).toHaveCount(0);
    await live.click();
    await expect(live).toHaveCount(0);
    await expect(handleOf(page, 'black')).toBeVisible();
    await undoOnce(page);
    await expect(live).toBeChecked();
    await rests(page);
    await auto.click();
    await expect(live).toHaveCount(0);
    await expect(numberIn(page, 'Black point')).toHaveValue('40');
    expect((await stepsOf(page)).map(({ toolId }) => toolId)).toEqual([
      'layer:levels',
    ]);
  });

  test('its points show what they lose while ⌥ is held, though a curve over them lifts black', async ({
    page,
  }) => {
    await open(page, grays());
    await addLayer(page, 'layer:levels', { auto: false });
    await addLayer(page, 'layer:curve', {
      curve: {
        rgb: [0, 0.2, 1, 0.9],
        red: [0, 0, 1, 1],
        green: [0, 0, 1, 1],
        blue: [0, 0, 1, 1],
      },
    });
    await lookAtPhoto(page);
    await openGroup(page, 'Levels');
    const places = [
      [0.05, 0.5],
      [0.9, 0.5],
    ] as const;
    for (const [key, by, end] of [
      ['black', 70, 'shadows'],
      ['white', -70, 'highlights'],
    ] as const) {
      const alone = page.locator(`[data-clipping-marks="${end}"]:visible`);
      await page.keyboard.down('Alt');
      await dragHandle(page, key, by, { up: false });
      await expect(alone).toBeVisible();
      await expect
        .poll(async () => (await shownAt(page, places)).map(([red]) => red), {
          message: key,
        })
        // The dark side lost shows black on white, the light side white on black.
        .toEqual([0, 255]);
      await page.keyboard.up('Alt');
      await expect(alone).toHaveCount(0);
      await page.mouse.up();
      await numberIn(
        page,
        key === 'black' ? 'Black point' : 'White point',
      ).fill(key === 'black' ? '0' : '255');
    }
    await expect(marksOf(page)).toHaveCount(0);
  });
});

test.describe('the curve', () => {
  test('is as wide as the column, whole in view with the line over it', async ({
    page,
  }) => {
    await open(page, roomPhoto());
    await openGroup(page, 'Curves');
    for (const width of [280, 480]) {
      const edge = page.getByRole('separator', {
        name: 'Width of the properties',
      });
      const at = await edge.boundingBox();
      const column = await ui(page).column.boundingBox();
      if (!at || !column) throw new Error('not laid out');
      await page.mouse.move(at.x + at.width / 2, 400);
      await page.mouse.down();
      await page.mouse.move(at.x + at.width / 2 + column.width - width, 400);
      await page.mouse.up();
      await settle(page);
      expect((await ui(page).column.boundingBox())?.width).toBe(width);
      const views = curveOf(page).getByRole('group', {
        name: 'What the curve shows',
      });
      await views.scrollIntoViewIfNeeded();
      await views.evaluate((element) =>
        element.scrollIntoView({ block: 'start' }),
      );
      await expect(views).toBeInViewport({ ratio: 1 });
      await expect(graphOf(page)).toBeInViewport({ ratio: 1 });
      const [box, histogram] = [
        await graphOf(page).boundingBox(),
        await histogramOf(page).boundingBox(),
      ];
      // Across is the tones: the same as in the histogram over it.
      expect(box?.x).toBe(histogram?.x);
      expect(box?.width).toBe(histogram?.width);
      expect(box?.height).toBeGreaterThan(200);
      expect(await wrappedLabels(page)).toEqual([]);
    }
  });

  test('has the tones behind it where its points take them, after the ranges', async ({
    page,
  }) => {
    await open(page, solidPhoto('gray.png', 200, 100, [128, 128, 128]));
    // One color all over is no photo to count, but these show what comes in.
    await openGroup(page, 'Curves');
    /** Where the one tone stands behind the curve, in levels. */
    const tone = async () => {
      const path = curveOf(page).locator('[data-ink="red green blue"]');
      return Number(/^M(\d+)/.exec((await path.getAttribute('d')) ?? '')?.[1]);
    };
    await expect.poll(tone).toBe(128);
    await showCurve(page, 'Ranges');
    await numberIn(page, 'Curve darks').fill('60');
    await numberIn(page, 'Curve lights').fill('40');
    await rests(page);
    // What the ranges make of it is what the photo becomes.
    const [[made]] = await colorsAt(page, [[0.5, 0.5]]);
    expect(made).not.toBe(128);
    expect(await tone()).toBe(128);
    // The line says so too.
    const line = await curveOf(page)
      .locator('fieldset svg path[stroke-width="2"]')
      .getAttribute('d');
    const heights = [...(line ?? '').matchAll(/[ML]([\d.]+) ([\d.]+)/g)].map(
      ([, x, y]) => [Number(x) * 2.55, 255 - Number(y) * 2.55],
    );
    const near = heights.reduce((best, each) =>
      Math.abs(each[0] - 128) < Math.abs(best[0] - 128) ? each : best,
    );
    expect(Math.abs(near[1] - made)).toBeLessThanOrEqual(2);
    await showCurve(page, 'RGB');
    await expect.poll(tone).toBe(made);
  });

  test('its points are dragged, put, typed and taken off, the graph with the hand', async ({
    page,
  }) => {
    await open(page, roomPhoto());
    await openGroup(page, 'Curves');
    await graphOf(page).evaluate((element) =>
      element.scrollIntoView({ block: 'end' }),
    );
    const box = await graphOf(page).boundingBox();
    if (!box) throw new Error('not laid out');
    const at = (x: number, y: number) =>
      [box.x + box.width * x, box.y + box.height * (1 - y)] as const;
    await page.mouse.move(...at(0.5, 0.5));
    await page.mouse.down();
    await expect(pointsOf(page)).toHaveCount(3);
    await page.mouse.move(...at(0.5, 0.7), { steps: 4 });
    // Before it is let go.
    const output = Number(await numberIn(page, 'Point output').inputValue());
    expect(Math.abs(output - 0.7 * 255)).toBeLessThanOrEqual(2);
    const point = await pointsOf(page).nth(1).boundingBox();
    expect(
      Math.abs((point?.y ?? 0) + (point?.height ?? 0) / 2 - at(0, 0.7)[1]),
    ).toBeLessThanOrEqual(2);
    await page.mouse.up();
    // A press beside it takes it, and puts no second one there.
    await page.mouse.move(...at(0.515, 0.4));
    await page.mouse.down();
    await page.mouse.move(...at(0.515, 0.6), { steps: 3 });
    await page.mouse.up();
    await expect(pointsOf(page)).toHaveCount(3);
    await numberIn(page, 'Point input').fill('100');
    await numberIn(page, 'Point output').fill('140');
    await expect
      .poll(() => pointsIn(page))
      .toEqual([
        [0, 0],
        [100, 140],
        [255, 255],
      ]);
    await pointsOf(page).nth(1).focus();
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('Shift+ArrowRight');
    await expect
      .poll(async () => (await pointsIn(page))[1])
      .toEqual([110, 141]);
    await page.keyboard.press('Delete');
    await expect(pointsOf(page)).toHaveCount(2);

    // Escape in a drag leaves nothing of it, the point it put with it.
    const before = await documentOf(page);
    await page.mouse.move(...at(0.3, 0.3));
    await page.mouse.down();
    await page.mouse.move(...at(0.3, 0.6), { steps: 3 });
    await page.keyboard.press('Escape');
    await page.mouse.up();
    await expect(pointsOf(page)).toHaveCount(2);
    expect(await documentOf(page)).toBe(before);
    // One drag, one undo.
    await page.mouse.move(...at(0.3, 0.3));
    await page.mouse.down();
    await page.mouse.move(...at(0.3, 0.6), { steps: 6 });
    await page.mouse.up();
    await undoOnce(page);
    await expect.poll(() => documentOf(page)).toBe(before);
  });

  test('its ranges part where their handles are, a step clear of one another', async ({
    page,
  }) => {
    await open(page, roomPhoto());
    await openGroup(page, 'Curves');
    await showCurve(page, 'Ranges');
    await dragHandle(page, 'splitShadows', 200);
    await expect(numberIn(page, 'Shadows split')).toHaveValue('49');
    await handleOf(page, 'splitMidtones').press('ArrowLeft');
    await expect(numberIn(page, 'Midtones split')).toHaveValue('50');
    await numberIn(page, 'Curve shadows').fill('30');
    expect(await valuesOf(page, 'layer:curve')).toMatchObject({
      shadows: 30,
      splitShadows: 49,
    });
    // Put back what is shown alone: the points stay.
    await curveOf(page)
      .getByRole('button', { name: 'Reset the ranges', exact: true })
      .click();
    await expect(numberIn(page, 'Curve shadows')).toHaveValue('0');
    await expect(numberIn(page, 'Shadows split')).toHaveValue('49');
  });
});

test.describe('picking a tone on the photo', () => {
  const GRAY = [120, 120, 120] as const;
  const SKY = [90, 140, 220] as const;
  /** Left gray, right sky, black along the top and white along the bottom. */
  const twoTones = () => ({
    name: 'tones.png',
    mimeType: 'image/png',
    buffer: pixelPng(400, 300, (x, y) =>
      y < 40 ? [3, 3, 3] : y >= 260 ? [255, 255, 255] : x < 200 ? GRAY : SKY,
    ),
  });
  const onGray: Point = [0.25, 0.5];
  const onSky: Point = [0.75, 0.5];
  const luma = ([r, g, b]: readonly number[]) =>
    Math.round(0.3 * r + 0.59 * g + 0.11 * b);

  const start = async (page: Page) => {
    await open(page, twoTones());
    await openGroup(page, 'Curves');
  };
  const drag = async (
    page: Page,
    [x, y]: Point,
    up: number,
    { release = true } = {},
  ) => {
    const at = await onPhoto(page, x, y);
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    if (up) await page.mouse.move(at.x, at.y - up, { steps: 5 });
    if (release) await page.mouse.up();
  };

  test('puts a point there, lighter up and darker down, one undo each', async ({
    page,
  }) => {
    await start(page);
    await takePicker(page);
    const before = await colorsAt(page, [onGray, onSky]);
    await drag(page, onGray, 30, { release: false });
    // The graph and its numbers follow the hand on the photo.
    await expect(pointsOf(page)).toHaveCount(3);
    await expect(numberIn(page, 'Point input')).toHaveValue('120');
    await expect(numberIn(page, 'Point output')).toHaveValue('150');
    await page.mouse.up();
    const [lighter] = await colorsAt(page, [onGray]);
    expect(lighter[0]).toBeGreaterThan(before[0][0] + 20);
    await undoOnce(page);
    await expect.poll(() => stepsOf(page)).toEqual([]);

    await drag(page, onSky, -30);
    expect((await pointsIn(page))[1]).toEqual([luma(SKY), luma(SKY) - 30]);
    const [, darker] = await colorsAt(page, [onGray, onSky]);
    expect(darker[1]).toBeLessThan(before[1][1] - 15);
    // Five levels from it, that point is taken, not another put beside it.
    await drag(page, onSky, 10);
    expect(await pointsIn(page)).toHaveLength(3);
    // Almost black and white: the ends.
    await drag(page, [0.5, 0.05], 20);
    await drag(page, [0.5, 0.95], -25);
    const points = await pointsIn(page);
    expect(points).toHaveLength(3);
    expect(points[0]).toEqual([0, 20]);
    expect(points[2]).toEqual([255, 230]);
    // One channel: its own level, on its own points.
    await showCurve(page, 'Blue');
    await drag(page, onSky, -40);
    expect((await pointsIn(page, 'blue'))[1]).toEqual([SKY[2], SKY[2] - 40]);
    expect(await pointsIn(page)).toEqual(points);
    await expect(picker(page)).toBeVisible();
  });

  test('on a curve bent already the place pressed moves', async ({ page }) => {
    await start(page);
    await addLayer(page, 'layer:curve', {
      curve: {
        rgb: [0, 0, 0.3, 0.15, 0.7, 0.85, 1, 1],
        red: [0, 0, 0.5, 0.65, 1, 1],
        green: [0, 0, 1, 1],
        blue: [0, 0, 1, 1],
      },
      darks: 50,
      lights: -30,
    });
    await lookAtPhoto(page);
    await rests(page);
    await takePicker(page);
    // Where its tone is on the curve shows before it is pressed.
    const at = await onPhoto(page, ...onSky);
    await page.mouse.move(at.x, at.y);
    await expect(curveOf(page).locator('[data-curve-mark]')).toBeVisible();
    const [before] = await colorsAt(page, [onSky]);
    await drag(page, onSky, 25);
    const [after] = await colorsAt(page, [onSky]);
    expect(luma(after)).toBeGreaterThan(luma(before) + 8);
    expect(await pointsIn(page)).toHaveLength(5);
  });

  test('reads what is under a text, and the photo cropped, turned and close up', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await start(page);
    await addLayer(page, 'layer:transform', { rotate: 90 });
    await addLayer(page, 'layer:crop', {
      aspect: 'free',
      area: { x: 0.1, y: 0.05, width: 0.8, height: 0.9 },
    });
    await put(page, 'layer:shape', {
      shape: 'rect',
      fill: '#ff0000',
      placement: { x: 0.2, y: 0.2, width: 0.3, height: 0.3, rotation: 0 },
    });
    await lookAtPhoto(page);
    await rests(page);
    await takePicker(page);
    // Turned: the gray half is the upper one, a shape over it.
    await drag(page, [0.35, 0.3], 20);
    expect((await pointsIn(page))[1]).toEqual([120, 140]);
    await undoOnce(page);
    await drag(page, [0.35, 0.8], 20);
    expect((await pointsIn(page))[1]).toEqual([luma(SKY), luma(SKY) + 20]);
    await undoOnce(page);
    await ui(page)
      .topBar.getByRole('button', { name: /Zoom in/ })
      .click();
    await settle(page);
    await drag(page, [0.35, 0.45], 20);
    expect((await pointsIn(page))[1]).toEqual([120, 140]);
  });

  test('Escape puts back the drag, then only the tool; something else selected puts it down', async ({
    page,
  }) => {
    await start(page);
    await takePicker(page);
    await drag(page, onGray, 20);
    const kept = await documentOf(page);
    await drag(page, onSky, 30, { release: false });
    await page.keyboard.press('Escape');
    await page.mouse.up();
    expect(await documentOf(page)).toBe(kept);
    await expect(picker(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(picker(page)).toHaveCount(0);
    expect(await documentOf(page)).toBe(kept);

    await takePicker(page);
    await showCurve(page, 'Ranges');
    await expect(picker(page)).toHaveCount(0);
    // From the ranges it goes to the points.
    await takePicker(page);
    await expect(
      curveOf(page).getByRole('button', { name: 'RGB', exact: true }),
    ).toHaveAttribute('aria-pressed', 'true');
    await put(page, 'layer:text', { text: 'Hi' });
    await expect(picker(page)).toHaveCount(0);
  });

  test('is on the curve layer selected, and by the keys the point has the arrows after', async ({
    page,
  }) => {
    await start(page);
    await addLayer(page, 'layer:shape', {
      shape: 'rect',
      fill: '#5a5a5a',
      placement: { x: 0, y: 0, width: 1, height: 1, rotation: 0 },
    });
    const over = await put(page, 'layer:curve');
    await expect(ui(page).selectionBar).toHaveAttribute('data-bar', 'curve');
    await takePicker(page);
    await expect(ui(page).selectionBar).toHaveAttribute('data-bar', 'curve');
    await picker(page).press('ArrowRight');
    await page.keyboard.press('Enter');
    const point = pointsOf(page).nth(1);
    await expect(point).toBeFocused();
    await page.keyboard.press('Shift+ArrowUp');
    await expect.poll(async () => (await pointsIn(page))[1]).toEqual([90, 100]);
    const steps = (await stepsOf(page)) as unknown as {
      stepId: string;
      toolId: string;
    }[];
    expect(steps.filter(({ toolId }) => toolId === 'layer:curve')).toHaveLength(
      1,
    );
    expect(over.stepId).toBeTruthy();
    await undoOnce(page);
    await undoOnce(page);
    expect(await pointsIn(page)).toHaveLength(2);
  });

  test('on a canvas with no photo under it changes nothing, and says what to do', async ({
    page,
  }) => {
    const room = await openImage(page, roomPhoto());
    await newCanvas(page, 400, 300, '#ffffff');
    await addLayer(page, 'layer:image', {
      photos: [room],
      placement: { x: 0.1, y: 0.1, width: 0.8, height: 0.8, rotation: 0 },
    });
    await lookAtPhoto(page);
    await openGroup(page, 'Curves');
    await takePicker(page);
    const before = await documentOf(page);
    await drag(page, [0.5, 0.5], 30);
    await expect(
      page.getByText('There is no photo under what you see'),
    ).toBeVisible();
    await expect(curveOf(page).locator('[data-curve-mark]')).toHaveCount(0);
    expect(await documentOf(page)).toBe(before);
  });
});

test.describe('levels and curves as the photo’s own', () => {
  test.describe('on a disk', () => {
    // A private window's room follows the machine's memory: on a small one it
    // is less than the system keeps free, and no project file opens.
    test.use({ diskProfile: true });

    test('are the file an agent’s same values make, and the same opened again', async ({
      page,
    }) => {
      test.setTimeout(60_000);
      await open(page, roomPhoto());
      // Whatever is moved first.
      await openGroup(page, 'Curves');
      await showCurve(page, 'Ranges');
      await numberIn(page, 'Curve lights').fill('25');
      await openGroup(page, 'Levels');
      await numberIn(page, 'Black point').fill('20');
      await numberIn(page, 'White point').fill('230');
      await numberOf(page, 'Exposure').fill('10');
      await expect
        .poll(async () => (await stepsOf(page)).map(({ toolId }) => toolId))
        .toEqual(['layer:adjust', 'layer:levels', 'layer:curve']);
      const mine = await exported(page);
      const project = await exported(page, { format: 'project' });
      await call(page, 'close_photo', { photoId: null });
      await pasteFile(page, {
        name: 'room.toollyst',
        mimeType: '',
        buffer: project.bytes,
      });
      expect((await exported(page)).base64).toBe(mine.base64);

      await openValues(page);
      await lookAtPhoto(page);
      await panelOf(page).getByRole('button', { name: 'Reset values' }).click();
      await expect.poll(() => stepsOf(page)).toEqual([]);
      await undoOnce(page);
      await expect.poll(async () => (await stepsOf(page)).length).toBe(3);
      await panelOf(page).getByRole('button', { name: 'Reset values' }).click();
      await expect.poll(() => stepsOf(page)).toEqual([]);
      await addLayer(page, 'layer:adjust', { exposure: 10 });
      await addLayer(page, 'layer:levels', {
        auto: false,
        black: 20,
        white: 230,
      });
      await addLayer(page, 'layer:curve', { lights: 25 });
      expect((await exported(page)).base64).toBe(mine.base64);
      expect((await photos(page)).length).toBe(1);
    });
  });

  test('a layer of either selected, or of threshold, has the same controls, no value twice', async ({
    page,
  }) => {
    await open(page, grays());
    await openValues(page);
    const parts = {
      'layer:levels': [levelsOf(page), 'Black point'],
      'layer:curve': [curveOf(page), null],
      'layer:threshold': [thresholdOf(page), 'Level'],
    } as const;
    for (const [toolId, [part, name]] of Object.entries(parts)) {
      const added = await put(page, toolId, {
        ...(toolId === 'layer:levels' ? { auto: false } : {}),
        ...(toolId === 'layer:threshold' ? {} : { mask: 'ellipse' }),
      });
      await expect(part).toBeVisible();
      await expect(
        part.locator('[data-histogram] path').first(),
      ).toBeAttached();
      if (name) {
        await expect(
          ui(page).column.getByRole('spinbutton', { name, exact: true }),
        ).toHaveCount(1);
      } else {
        await expect(ui(page).column.locator('[data-curve]')).toHaveCount(1);
        await showCurve(page, 'Ranges');
        await expect(
          ui(page).column.getByRole('spinbutton', {
            name: /^(Curve )?lights$/i,
          }),
        ).toHaveCount(1);
        await showCurve(page, 'RGB');
      }
      await call(page, 'remove', { photoId: null, id: added.stepId });
    }
    // The level that parts black from white, by its handle.
    await put(page, 'layer:threshold');
    await dragHandle(page, 'level', 30);
    const level = Number(await numberIn(page, 'Level').inputValue());
    expect(Math.abs(level - 158)).toBeLessThanOrEqual(1);
    await undoOnce(page);
    await expect(numberIn(page, 'Level')).toHaveValue('128');
  });
});

for (const [language, path] of [
  ['English', '/'],
  ['Korean', '/ko'],
] as const) {
  for (const theme of ['light', 'dark'] as const) {
    test(`the ranges and a picked point fit every window: ${language}, ${theme}`, async ({
      page,
    }) => {
      test.setTimeout(60_000);
      const korean = language === 'Korean';
      await page.emulateMedia({ colorScheme: theme });
      await page.goto(path);
      await open(page, roomPhoto());
      for (const [width, height] of [
        [1280, 800],
        [1024, 768],
        [820, 1180],
        [390, 844],
        [360, 560],
      ] as const) {
        await page.setViewportSize({ width, height });
        await settle(page);
        await openGroup(page, korean ? '레벨' : 'Levels');
        await openGroup(page, korean ? '커브' : 'Curves');
        const column = ui(page).column;
        for (const view of ['RGB', korean ? '구간' : 'Ranges']) {
          await showCurve(page, view);
          if (view === 'RGB') await pointsOf(page).first().focus();
          else {
            await numberIn(
              page,
              korean ? '커브 어두운 톤' : 'Curve darks',
            ).fill('-100');
          }
          const where = `${language}, ${theme}, ${view}, ${width}×${height}`;
          const bar = column.locator('[data-bar]');
          expect(await misplaced(bar), where).toEqual([]);
          expect(await cutValues(bar), where).toEqual([]);
          expect(await wrappedLabels(page), where).toEqual([]);
          await expectNoCutText(page, where);
          await expectNoHorizontalOverflow(page);
        }
        await press(page, 'Escape');
      }
    });
  }
}
