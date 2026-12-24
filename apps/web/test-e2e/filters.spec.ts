import type { Page } from '@playwright/test';

import {
  FILTER_ICONS,
  largeScene,
  openAdd,
  SEEN,
  scene,
  steps,
  tilePictures,
  toolIds,
  VARIED,
  watchTiles,
} from './add-sheet';
import { decode, type Point } from './engine/agent';
import {
  callTool,
  expect,
  layoutChanges,
  measureLayout,
  openWithPicker,
  pixelPng,
  settle,
  test,
  ui,
} from './fixtures';

/*
 * The Filters tab and what its filters do on the photo: a tile for each
 * thing they do, drawn on the photo, laid one over another, and a light or
 * a center dragged where it should be (docs/build/items/S-17.md).
 */

const undo = (page: Page) => page.keyboard.press('ControlOrMeta+z');
const idle = (page: Page) =>
  expect(page.locator('[aria-busy="true"]')).toHaveCount(0, {
    timeout: 30_000,
  });

async function openFilters(page: Page) {
  const sheet = await openAdd(page);
  await sheet.getByRole('tab', { name: 'Filters' }).click();
  return sheet;
}

/** Adds a filter by its tile. */
async function addFilter(page: Page, name: string) {
  const sheet = await openFilters(page);
  await sheet.getByRole('button', { name, exact: true }).click();
  await expect(sheet).toBeHidden();
  await idle(page);
}

const add = (
  page: Page,
  toolId: string,
  values: Record<string, unknown> | null = null,
) =>
  callTool(
    page,
    'add_layer',
    { photoId: null, toolId, values, layerId: null },
    'auto',
  );

/** RGB of the photo as it shows now, at 0–1 points. */
async function colorsAt(page: Page, points: Point[]) {
  await idle(page);
  const { content } = await callTool(
    page,
    'render_photo',
    { photoId: null, maxSide: 1000 },
    'ask',
  );
  const picture = content.find((part) => part.type === 'image');
  if (picture?.type !== 'image') throw new Error('no picture');
  const { pixels } = await decode(
    page,
    { base64: picture.data, mimeType: picture.mimeType },
    points,
  );
  return pixels.map((pixel) => pixel.slice(0, 3));
}

/** The points dragged on the photo, across then down in reading order. */
const pointsOn = (page: Page) =>
  page.getByRole('button', { name: /Arrow keys move it\.$/ });

/** Where a share of the photo is on the screen. */
async function onScreen(page: Page, x: number, y: number) {
  const box = await ui(page).stage.boundingBox();
  if (!box) throw new Error('no photo');
  return { x: box.x + box.width * x, y: box.y + box.height * y };
}

/** Drags the nth point to a share of the photo. */
async function dragPoint(page: Page, nth: number, x: number, y: number) {
  const box = await pointsOn(page).nth(nth).boundingBox();
  if (!box) throw new Error('no point');
  // Not by its very middle: it must not jump there.
  const [fromX, fromY] = [
    box.x + box.width / 2 + 3,
    box.y + box.height / 2 - 2,
  ];
  const to = await onScreen(page, x, y);
  await page.mouse.move(fromX, fromY);
  await page.mouse.down();
  await page.mouse.move(to.x + 3, to.y - 2, { steps: 8 });
  await page.mouse.up();
}

/** One of the last step's values, or its start's. */
async function settingOf(page: Page, name: string, start: number) {
  const last = (await steps(page)).at(-1);
  return Number(last?.values?.[name] ?? start);
}

/** A picture whose red tells how far across it is, its green how far down. */
const ramp = (width = 640, height = 400) => ({
  name: 'ramp.png',
  mimeType: 'image/png',
  buffer: pixelPng(width, height, (x, y) => [
    Math.round((x / (width - 1)) * 255),
    Math.round((y / (height - 1)) * 255),
    0,
  ]),
});

const gray = (width = 640, height = 400) => ({
  name: 'gray.png',
  mimeType: 'image/png',
  buffer: pixelPng(width, height, () => [90, 90, 90]),
});

for (const ratio of [1, 2]) {
  test.describe(`at ${ratio} device pixels a pixel`, () => {
    test.use({ deviceScaleFactor: ratio });

    test('every filter’s tile shows on the photo what it does, no two alike', async ({
      page,
    }) => {
      test.setTimeout(120_000);
      await watchTiles(page);
      await page.goto('/');
      await openWithPicker(page, [scene()]);
      await openFilters(page);
      const { shown, plain } = await tilePictures(page, FILTER_ICONS);
      expect(plain.sort()).toEqual([...FILTER_ICONS].sort());
      expect(shown).toHaveLength(105 - FILTER_ICONS.length);
      for (const { name, apart, varied } of shown) {
        expect.soft(apart, name).toBeGreaterThanOrEqual(SEEN);
        expect.soft(varied, name).toBeGreaterThanOrEqual(VARIED);
      }
      const prints = shown.map(({ print }) => print);
      expect(
        shown.filter(({ print }, at) => prints.indexOf(print) !== at),
      ).toEqual([]);
    });
  });
}

test('one of every layer, and of every heading, goes right over the selected one; one undo each', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.goto('/');
  await openWithPicker(page, [scene()]);
  const low = (await add(page, 'layer:curve')).data as { stepId: string };
  await add(page, 'layer:hue');
  await callTool(
    page,
    'select',
    { photoId: null, id: low.stepId, same: null },
    'auto',
  );
  for (const [name, toolId, values] of [
    ['Sepia', 'layer:filter', { look: 'sepia' }],
    ['Stained glass', 'layer:gallery', { effect: 'stained-glass' }],
    ['Crosshatch', 'layer:gallery', { effect: 'crosshatch' }],
    ['Pencil sketch', 'layer:sketch', undefined],
    ['Grain texture', 'layer:gallery', { effect: 'grain' }],
    ['Pinch', 'layer:distort', { method: 'pinch' }],
    ['Four-way mirror', 'layer:mirror', { keep: 'quad' }],
    ['Displace', 'layer:displace', { from: 'under' }],
    ['Offset', 'layer:offset', undefined],
    ['Shear', 'layer:shear', undefined],
    ['Oil paint', 'layer:stylize', { method: 'oil' }],
    ['Glitch', 'layer:glitch', undefined],
    ['Crystallize', 'layer:pixelate', { method: 'crystallize' }],
    ['Halftone', 'layer:halftone', undefined],
    ['Movie lens flare', 'layer:lens-flare', { lens: 'movie' }],
    ['Directional light', 'layer:lighting', { light: 'infinite', height: 40 }],
    ['Clouds', 'layer:clouds', undefined],
    ['Custom filter', 'layer:custom', undefined],
    ['SVG filter', 'layer:svg-filter', undefined],
    ['De-interlace', 'layer:deinterlace', undefined],
    ['NTSC colors', 'layer:ntsc', undefined],
  ] as const) {
    await addFilter(page, name);
    const rows = await steps(page);
    // The bottom one first.
    const ids = rows.map((row) => row.toolId);
    expect([...ids].sort(), name).toEqual(
      ['layer:curve', 'layer:hue', toolId].sort(),
    );
    expect(ids[1], name).toBe(toolId);
    if (values) expect(rows[1].values, name).toMatchObject(values);
    else expect(rows[1].values, name).toBeUndefined();
    await undo(page);
    await expect.poll(async () => (await steps(page)).length, name).toBe(2);
  }
});

for (const [path, tab, stained, typed] of [
  ['/', 'Recent', 'Stained glass', ['stained glass', 'stainedglass']],
  ['/ko', '최근', '스테인드 글라스', ['스테인드글라스', 'stained glass']],
] as const) {
  test(`found by what it does on ${path}, added with Enter, and kept as used last`, async ({
    page,
  }) => {
    await page.goto(path);
    await openWithPicker(page, [scene()]);
    const pinch = path === '/' ? 'Pinch' : '핀치';
    for (const [word, name, toolId] of [
      [typed[0], stained, 'layer:gallery'],
      [typed[1], stained, 'layer:gallery'],
      [pinch, pinch, 'layer:distort'],
      ['pinch', pinch, 'layer:distort'],
    ]) {
      const sheet = await openAdd(page);
      await sheet.getByRole('combobox').fill(word);
      await expect(sheet.getByRole('option').first(), word).toHaveText(name);
      await page.keyboard.press('Enter');
      await expect(sheet).toBeHidden();
      await expect.poll(() => toolIds(page), word).toEqual([toolId]);
      await undo(page);
      await expect.poll(() => toolIds(page)).toEqual([]);
    }
    const sheet = await openAdd(page);
    await expect(sheet.getByRole('tab', { name: tab })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(page.locator('[data-tiles] button')).toHaveText([
      pinch,
      stained,
    ]);
  });
}

test('one filter over another, called what they do; their order is the picture’s, and the sheet opens again where it was', async ({
  page,
}) => {
  const { layers, layerRows } = ui(page);
  await page.goto('/');
  await openWithPicker(page, [scene()]);
  const names = ['Mosaic', 'Find edges', 'Sepia'];
  for (const name of names) await addFilter(page, name);
  await layers.getByRole('button').first().click();
  for (const [at, name] of [...names].reverse().entries()) {
    await expect(layerRows.nth(at)).toContainText(name);
  }

  // The name follows the value.
  await callTool(
    page,
    'set_values',
    {
      photoId: null,
      stepId: (await steps(page))[0].stepId,
      values: { method: 'crystallize' },
      props: null,
    },
    'auto',
  );
  await expect(layerRows.nth(2)).toContainText('Crystallize');
  await undo(page);
  await expect(layerRows.nth(2)).toContainText('Mosaic');

  const places: Point[] = [];
  for (let x = 0.05; x < 1; x += 0.1) {
    for (let y = 0.1; y < 1; y += 0.1) places.push([x, y]);
  }
  const before = await colorsAt(page, places);
  // Find edges, then Mosaic over it.
  await layerRows.nth(1).click({ button: 'right' });
  await page.getByRole('menuitem', { name: /^Send backward/ }).click();
  await expect(layerRows.nth(1)).toContainText('Mosaic');
  const after = await colorsAt(page, places);
  expect(after).not.toEqual(before);
  await undo(page);
  await expect(layerRows.nth(1)).toContainText('Find edges');
  expect(await colorsAt(page, places)).toEqual(before);

  // Sepia is up in the first heading; go down, add, and be back there.
  let sheet = await openAdd(page);
  await expect(sheet.getByRole('tab', { name: 'Filters' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  const list = page.locator('[data-tiles]');
  await sheet
    .getByRole('navigation', { name: 'Kinds of filters' })
    .getByRole('button', { name: 'Light & clouds' })
    .click();
  await expect(sheet.getByRole('button', { name: 'Spotlight' })).toBeInViewport(
    { ratio: 1 },
  );
  await expect(
    sheet.getByRole('button', { name: 'Light & clouds' }),
  ).toHaveAttribute('aria-current', 'true');
  await settle(page);
  // The smooth scroll over.
  await expect
    .poll(async () => {
      const one = await list.evaluate((each) => each.scrollTop);
      await page.waitForTimeout(100);
      return one === (await list.evaluate((each) => each.scrollTop));
    })
    .toBe(true);
  const top = await list.evaluate((each) => each.scrollTop);
  expect(top).toBeGreaterThan(1000);
  await sheet.getByRole('button', { name: 'Clouds', exact: true }).click();
  sheet = await openAdd(page);
  expect(await list.evaluate((each) => each.scrollTop)).toBe(top);
  // Added from another tab: opened as ever.
  await sheet.getByRole('tab', { name: 'Effects' }).click();
  expect(await list.evaluate((each) => each.scrollTop)).toBe(0);
  await sheet.getByRole('button', { name: 'Median' }).click();
  sheet = await openAdd(page);
  await expect(sheet.getByRole('tab', { name: 'Recent' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
});

test('nothing moves as its headings are gone to', async ({ page }) => {
  await page.goto('/');
  await openWithPicker(page, [scene()]);
  const sheet = await openFilters(page);
  await settle(page);
  const parts =
    '[role="dialog"], [role="combobox"], [role="tablist"], [data-tiles], nav button';
  const before = await measureLayout(page, parts);
  const chips = sheet
    .getByRole('navigation', { name: 'Kinds of filters' })
    .getByRole('button');
  // Those in sight; the row itself goes sideways for the last ones.
  for (const name of ['Texture', 'Artistic', 'Sketch']) {
    await chips.filter({ hasText: name }).click();
    await expect(chips.filter({ hasText: name })).toHaveAttribute(
      'aria-current',
      'true',
    );
    expect(layoutChanges(before, await measureLayout(page, parts))).toEqual([]);
  }
});

test('a light is dragged on the photo, and shines where it was let go', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await page.goto('/');
  await openWithPicker(page, [gray()]);

  // A flare: the brightest place is the light.
  await addFilter(page, 'Zoom lens flare');
  await expect(pointsOn(page)).toHaveCount(1);
  await dragPoint(page, 0, 0.7, 0.25);
  expect(Math.abs((await settingOf(page, 'x', 30)) - 70)).toBeLessThan(0.5);
  expect(Math.abs((await settingOf(page, 'y', 30)) - 25)).toBeLessThan(0.5);
  const [light, , was] = await colorsAt(page, [
    [0.7, 0.25],
    [0.5, 0.5],
    [0.3, 0.3],
  ]);
  expect(light[0]).toBeGreaterThan(200);
  expect(was[0]).toBeLessThan(light[0] - 60);
  await undo(page);
  await undo(page);

  // A spot and where it aims.
  await addFilter(page, 'Spotlight');
  await expect(pointsOn(page)).toHaveCount(2);
  await dragPoint(page, 0, 0.2, 0.15);
  await dragPoint(page, 1, 0.75, 0.3);
  for (const [name, start, to] of [
    ['x', 30, 20],
    ['y', 20, 15],
    ['toX', 50, 75],
    ['toY', 55, 30],
  ] as const) {
    expect(
      Math.abs((await settingOf(page, name, start)) - to),
      name,
    ).toBeLessThan(0.5);
  }
  const [aimed, away] = await colorsAt(page, [
    [0.75, 0.3],
    [0.3, 0.9],
  ]);
  expect(aimed[0]).toBeGreaterThan(away[0] + 30);
  for (let i = 0; i < 3; i++) await undo(page);

  // A lamp.
  await addFilter(page, 'Point light');
  await dragPoint(page, 0, 0.65, 0.35);
  expect(Math.abs((await settingOf(page, 'x', 30)) - 65)).toBeLessThan(0.5);
  const [lit, dark] = await colorsAt(page, [
    [0.65, 0.35],
    [0.1, 0.9],
  ]);
  expect(lit[0]).toBeGreaterThan(dark[0] + 30);
});

test('the way the sun comes from is dragged by its arrow, and the picture turns with it', async ({
  page,
}) => {
  await page.goto('/');
  await openWithPicker(page, [scene()]);
  await addFilter(page, 'Directional light');
  await expect(pointsOn(page)).toHaveCount(1);
  await expect(pointsOn(page)).toHaveAccessibleName(
    /^Where the light comes from: 30% across, 20% down/,
  );
  const places: Point[] = [];
  for (let x = 0.05; x < 1; x += 0.05) places.push([x, 0.3], [x, 0.7]);
  const before = await colorsAt(page, places);
  await dragPoint(page, 0, 0.8, 0.3);
  expect(Math.abs((await settingOf(page, 'x', 30)) - 80)).toBeLessThan(0.5);
  expect(Math.abs((await settingOf(page, 'y', 20)) - 30)).toBeLessThan(0.5);
  expect(await colorsAt(page, places)).not.toEqual(before);
});

test('a distortion’s center goes where it is dragged, zoomed in and moved too', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.goto('/');
  await openWithPicker(page, [ramp()]);
  /** How far from the picture under it the photo reads at places round one. */
  const roundIt = async (x: number, y: number) => {
    const places: Point[] = [
      [x, y],
      [x - 0.06, y],
      [x + 0.06, y],
      [x, y - 0.06],
      [x, y + 0.06],
    ];
    const colors = await colorsAt(page, places);
    return colors.map(([r, g], at) => [
      r - places[at][0] * 255,
      g - places[at][1] * 255,
    ]);
  };
  for (const name of [
    'Spherize',
    'Pinch',
    'Twirl',
    'Zigzag',
    'Rectangular to polar',
  ]) {
    await addFilter(page, name);
    await expect(pointsOn(page), name).toHaveCount(1);
    await dragPoint(page, 0, 0.35, 0.4);
    for (const [prop, to] of [
      ['centerX', 35],
      ['centerY', 40],
    ] as const) {
      expect(
        Math.abs((await settingOf(page, prop, 50)) - to),
        name,
      ).toBeLessThan(0.5);
    }
    const [middle, ...round] = await roundIt(0.35, 0.4);
    if (name === 'Rectangular to polar') {
      // The top edge is there: green, how far down it is, is none.
      const [center] = await colorsAt(page, [[0.35, 0.4]]);
      expect(center[1]).toBeLessThan(12);
    } else {
      // It stays, and what is round it moves alike on either side.
      expect(Math.hypot(...middle), name).toBeLessThan(6);
      const [left, right, up, down] = round;
      for (const [one, other] of [
        [left, right],
        [up, down],
      ]) {
        expect(Math.hypot(...one), name).toBeGreaterThan(1.5);
        expect(
          Math.hypot(one[0] + other[0], one[1] + other[1]),
          name,
        ).toBeLessThan(6);
      }
    }
    await undo(page);
    await undo(page);
    await expect.poll(() => toolIds(page)).toEqual([]);
  }

  // Closer, and off to a side.
  await addFilter(page, 'Pinch');
  const zoom = ui(page).editor.getByRole('toolbar', { name: 'Zoom' });
  for (let i = 0; i < 2; i++) {
    await zoom.getByRole('button', { name: 'Zoom in' }).click();
  }
  const middle = await onScreen(page, 0.5, 0.5);
  await page.mouse.move(middle.x, middle.y - 80);
  await page.mouse.wheel(60, -90);
  await settle(page);
  await dragPoint(page, 0, 0.55, 0.35);
  expect(Math.abs((await settingOf(page, 'centerX', 50)) - 55)).toBeLessThan(
    0.5,
  );
  expect(Math.abs((await settingOf(page, 'centerY', 50)) - 35)).toBeLessThan(
    0.5,
  );
  const [still] = await roundIt(0.55, 0.35);
  expect(Math.hypot(...still)).toBeLessThan(6);
});

test('a drag is one undo however long it rests, the next one another', async ({
  page,
}) => {
  await page.goto('/');
  await openWithPicker(page, [ramp()]);
  await addFilter(page, 'Twirl');
  const at = () => settingOf(page, 'centerX', 50);
  const box = await pointsOn(page).boundingBox();
  if (!box) throw new Error('no point');
  const from = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x - 60, from.y, { steps: 4 });
  // Longer than edits of one value merge for.
  await page.waitForTimeout(2000);
  await page.mouse.move(from.x - 120, from.y, { steps: 4 });
  await page.mouse.up();
  const first = await at();
  expect(first).toBeLessThan(45);
  await dragPoint(page, 0, 0.8, 0.4);
  expect(await at()).toBeCloseTo(80, 0);
  await undo(page);
  await expect.poll(at).toBe(first);
  await undo(page);
  await expect.poll(at).toBe(50);
  expect(await toolIds(page)).toEqual(['layer:distort']);
});

test('by the keys: a point is reached with Tab, said, and moved 1% or 10%', async ({
  page,
}) => {
  await page.goto('/');
  await openWithPicker(page, [gray()]);
  await addFilter(page, 'Point light');
  const point = pointsOn(page);
  for (let i = 0; i < 60; i++) {
    if (await point.evaluate((each) => each === document.activeElement)) break;
    await page.keyboard.press('Tab');
  }
  await expect(point).toBeFocused();
  await expect(point).toHaveAccessibleName(
    'Where the light is: 30% across, 20% down. Arrow keys move it.',
  );
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Shift+ArrowDown');
  await expect(point).toHaveAccessibleName(
    'Where the light is: 31% across, 30% down. Arrow keys move it.',
  );
  // Never off the photo.
  for (let i = 0; i < 5; i++) await page.keyboard.press('Shift+ArrowUp');
  expect(await settingOf(page, 'y', 20)).toBe(0);
  // Its slider moves it too: the way without a drag.
  await callTool(
    page,
    'set_values',
    {
      photoId: null,
      stepId: (await steps(page))[0].stepId,
      values: { x: 64 },
      props: null,
    },
    'auto',
  );
  await expect(point).toHaveAccessibleName(/64% across/);
});

test('a mask’s handles are dragged beside the point, chosen again too', async ({
  page,
}) => {
  await page.goto('/');
  await openWithPicker(page, [ramp()]);
  await add(page, 'layer:hue');
  const { data } = await add(page, 'layer:distort', {
    method: 'pinch',
    centerX: 30,
    centerY: 30,
    mask: 'ellipse',
    maskArea: { x: 0.45, y: 0.1, width: 0.3, height: 0.35 },
  });
  const { stepId } = data as { stepId: string };
  const choose = (id: string) =>
    callTool(page, 'select', { photoId: null, id, same: null }, 'auto');
  const other = (await steps(page)).find((row) => row.stepId !== stepId);
  await choose(other?.stepId as string);
  await expect(pointsOn(page)).toHaveCount(0);
  await choose(stepId);
  await expect(pointsOn(page)).toHaveCount(1);
  await dragPoint(page, 0, 0.2, 0.25);
  const row = async () =>
    (await steps(page)).find((each) => each.stepId === stepId)?.values;
  expect(Number((await row())?.centerX)).toBeCloseTo(20, 0);
  // The ellipse, by its middle.
  const from = await onScreen(page, 0.6, 0.275);
  const to = await onScreen(page, 0.7, 0.3);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 5 });
  await page.mouse.up();
  const area = (await row())?.maskArea as { x: number };
  expect(area.x).toBeCloseTo(0.55, 1);
  expect(Number((await row())?.centerX)).toBeCloseTo(20, 0);
});

test('no point on a layer hidden, locked, picked with another, or with no place of its own', async ({
  page,
}) => {
  const { stage } = ui(page);
  await page.goto('/');
  await openWithPicker(page, [ramp()]);
  const { data } = await add(page, 'layer:distort', { method: 'pinch' });
  const { stepId } = data as { stepId: string };
  const show = () => expect(pointsOn(page)).toHaveCount(1);
  const none = (why: string) => expect(pointsOn(page), why).toHaveCount(0);
  await show();
  for (const method of ['wave', 'ripple', 'rectangular']) {
    await callTool(
      page,
      'set_values',
      { photoId: null, stepId, values: { method }, props: null },
      'auto',
    );
    await none(method);
    await undo(page);
    await show();
  }
  const hide = (hidden: boolean) =>
    callTool(page, 'set_hidden', { photoId: null, id: stepId, hidden }, 'auto');
  await hide(true);
  await none('hidden');
  await hide(false);
  await show();
  const lock = () =>
    callTool(
      page,
      'layer',
      { photoId: null, id: stepId, action: 'lock', with: null, name: null },
      'auto',
    );
  await lock();
  await none('locked');
  await undo(page);
  await show();
  // Two shapes picked together on the photo: the distortion isn't in hand.
  for (const x of [0.1, 0.6]) {
    await add(page, 'layer:shape', {
      placement: { x, y: 0.1, width: 0.2, height: 0.2, rotation: 0 },
    });
  }
  const box = await stage.boundingBox();
  if (!box) throw new Error('no photo');
  const at = (x: number) => ({ x: box.width * x, y: box.height * 0.2 });
  await stage.click({ position: at(0.2) });
  await stage.click({ position: at(0.7), modifiers: ['Shift'] });
  await none('two picked');
});

test('where the settings rise over the dock they cover no point, and are out of sight while one is dragged', async ({
  page,
}) => {
  const { selectionBar, editor } = ui(page);
  // A window as a tablet held up: beside the column nothing covers the photo.
  await page.setViewportSize({ width: 820, height: 1180 });
  await page.goto('/');
  await openWithPicker(page, [scene()]);
  const covered = async () => {
    const bar = await selectionBar.boundingBox();
    if (!bar) throw new Error('no bar');
    const boxes = await pointsOn(page).evaluateAll((all) =>
      all.map((each) => each.getBoundingClientRect().toJSON()),
    );
    return boxes.filter(
      (box) =>
        box.right > bar.x &&
        box.left < bar.x + bar.width &&
        box.bottom > bar.y &&
        box.top < bar.y + bar.height,
    ).length;
  };
  for (const name of ['Pinch', 'Spotlight', 'Zoom lens flare']) {
    await addFilter(page, name);
    await settle(page);
    expect(await covered(), name).toBe(0);
    const zoom = await editor
      .getByRole('toolbar', { name: 'Zoom' })
      .boundingBox();
    const bar = await selectionBar.boundingBox();
    if (!zoom || !bar) throw new Error('not laid out');
    expect(bar.y + bar.height <= zoom.y || bar.x + bar.width <= zoom.x).toBe(
      true,
    );
  }
  // Under where the settings are, and let go there.
  const bar = await selectionBar.boundingBox();
  const point = await pointsOn(page).boundingBox();
  if (!bar || !point) throw new Error('not laid out');
  await page.mouse.move(point.x + point.width / 2, point.y + point.height / 2);
  await page.mouse.down();
  await page.mouse.move(bar.x + bar.width / 2, bar.y + 60, { steps: 8 });
  await expect(selectionBar).toHaveCSS('opacity', '0');
  await page.mouse.up();
  await expect(selectionBar).toHaveCSS('opacity', '1');
  expect(await covered()).toBe(0);
});

test('on a 24 MP photo, Oil paint goes on with strokes to be seen', async ({
  page,
}) => {
  test.setTimeout(180_000);
  await page.goto('/');
  await openWithPicker(page, [await largeScene(page)]);
  const places: Point[] = [];
  for (let x = 0.005; x < 1; x += 0.01) {
    for (let y = 0.0075; y < 1; y += 0.015) places.push([x, y]);
  }
  const before = await colorsAt(page, places);
  const sheet = await openFilters(page);
  await sheet.getByRole('button', { name: 'Oil paint', exact: true }).click();
  expect((await steps(page))[0].values).toEqual({ method: 'oil', brush: 30 });
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0, {
    timeout: 150_000,
  });
  const after = await colorsAt(page, places);
  let sum = 0;
  for (const [at, color] of after.entries()) {
    for (let c = 0; c < 3; c++) sum += Math.abs(color[c] - before[at][c]);
  }
  expect(sum / (after.length * 3)).toBeGreaterThanOrEqual(SEEN);
});
