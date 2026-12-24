import type { Locator, Page } from '@playwright/test';

import { addByTyping, steps, scene as strongScene } from './add-sheet';
import { boxAt, onPhoto, openGroup, openValues, pickStep, put } from './column';
import {
  becomes,
  dragSlider,
  dropper,
  expectEveryValue,
  fill,
  GROUPS,
  loupe,
  loupeColor,
  numberOf,
  open,
  openEvery,
  panelOf,
  pickAt,
  press,
  RAW_GROUPS,
  readAt,
  takeDropper,
  undoOnce,
  waits,
} from './develop';
import {
  addLayer,
  call,
  colorsAt,
  decode,
  exported,
  type Point,
  photos,
  standInLibRaw,
} from './engine/agent';
import {
  CARD,
  H,
  light,
  placeOf,
  RAW,
  roomPhoto,
  spread,
  stepsOf,
  values16,
  valuesOf,
  W,
} from './engine/develop';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  openWithPicker,
  photo,
  pixelPng,
  settle,
  stubCutoutModel,
  test,
  ui,
  wrappedLabels,
} from './fixtures';
import { cutValues, misplaced } from './settings-panels';

/*
 * The develop panel in the column: the photo's own light and color, a RAW's
 * on its camera data, and the white balance dropper
 * (docs/build/items/S-10.md, "완료 기준"). The tablet's and the phone's are
 * develop.tablet.spec.ts and develop.mobile.spec.ts; what an agent does with
 * the same is engine/develop.spec.ts.
 */

const documentOf = async (page: Page) => JSON.stringify(await stepsOf(page));

/** Which values of the panel are whole in view. */
async function inView(page: Page, names: readonly string[]) {
  const seen: string[] = [];
  for (const name of names) {
    const box = numberOf(page, name);
    const whole = await box.evaluate((input) => {
      const { top, bottom } = input.getBoundingClientRect();
      const at = (y: number) => {
        const { left, width } = input.getBoundingClientRect();
        return input.contains(document.elementFromPoint(left + width / 2, y));
      };
      return at(top + 2) && at(bottom - 2);
    });
    if (whole) seen.push(name);
  }
  return seen;
}

/** A RAW's camera data is here. */
const ready = (page: Page) =>
  expect.poll(() => waits(page, 'exposure')).toBe(false);

const LIGHT = GROUPS.Light.map(([name]) => name);

test.describe('the panel', () => {
  test('has every value once, in order, each on its layer', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await page.goto('/');
    await open(page, roomPhoto());
    await expectEveryValue(page, GROUPS);
    // The profile on Light's own line; its amount comes with one.
    const panel = panelOf(page);
    await panel
      .getByRole('combobox', { name: 'Profile' })
      .selectOption('vivid');
    await becomes(page, 'layer:adjust', 'profile').toBe('vivid');
    await fill(page, 'Profile amount', 60);
    await becomes(page, 'layer:adjust', 'profileAmount').toBe(60);
    // Its highlights only where a style brings light back.
    await expect(numberOf(page, 'Vignette highlights')).toHaveCount(0);
    await panel
      .getByRole('combobox', { name: 'Vignette style' })
      .selectOption('highlight');
    await fill(page, 'Vignette highlights', 38);
    await becomes(page, 'layer:vignette', 'highlights').toBe(38);
    await panel.getByRole('button', { name: 'Reset values' }).click();
    await expect.poll(() => stepsOf(page)).toEqual([]);
  });

  test('on a RAW, exposure, temperature and tint are on its camera data, the rest where a photo’s are', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await standInLibRaw(page, W, H, values16(light));
    await page.goto('/');
    await open(page, RAW);
    await expectEveryValue(page, RAW_GROUPS);
    await panelOf(page).getByRole('switch', { name: 'Auto exposure' }).click();
    await becomes(page, 'layer:raw', 'auto').toBe(false);
    // Reset puts them all back; the RAW's step stays, as it started.
    await panelOf(page).getByRole('button', { name: 'Reset values' }).click();
    await expect
      .poll(async () => (await stepsOf(page)).map(({ toolId }) => toolId))
      .toEqual(['layer:raw']);
    const { linear: _, ...left } = (await valuesOf(page, 'layer:raw')) ?? {};
    expect(left).toEqual({});
    await expect(numberOf(page, 'Exposure')).toHaveValue('0');
  });

  test('opens Light and Color, folds the rest, and stays as it was folded', async ({
    page,
  }) => {
    await page.goto('/');
    await open(page, roomPhoto());
    const panel = await openValues(page).then(() => panelOf(page));
    const folds = () =>
      panel
        .locator('h3 button')
        .evaluateAll((all) =>
          all.map((each) => each.getAttribute('aria-expanded') === 'true'),
        );
    // Light and Color, of all nine.
    const opened = (...first: boolean[]) =>
      Object.keys(GROUPS).map((_, i) => first[i] ?? false);
    expect(await folds()).toEqual(opened(true, true));
    // What is seen first under the histogram, with nothing scrolled.
    expect(await inView(page, LIGHT)).toEqual(
      expect.arrayContaining(LIGHT.slice(0, 5)),
    );
    await page.setViewportSize({ width: 1024, height: 768 });
    await settle(page);
    expect(await inView(page, LIGHT)).toEqual(
      expect.arrayContaining(LIGHT.slice(0, 3)),
    );
    await page.setViewportSize({ width: 1280, height: 800 });

    await openGroup(page, 'Effects');
    await fill(page, 'Clarity', 20);
    await fill(page, 'Vignette', -30);
    const heading = (name: RegExp) => panel.getByRole('button', { name });
    await heading(/^Effects/).click();
    await heading(/^Color( \d+ changed)?$/).click();
    await expect(heading(/^Effects/)).toHaveAccessibleName(/2 changed/);
    await expect(numberOf(page, 'Clarity')).toHaveCount(0);
    expect(await folds()).toEqual(opened(true));

    await page.goto('/');
    await open(page, roomPhoto());
    await openValues(page);
    expect(await folds()).toEqual(opened(true));
  });

  test('puts back one value, a group or all of them, and a drag is one undo', async ({
    page,
  }) => {
    await page.goto('/');
    await open(page, roomPhoto());
    await openEvery(page);
    const panel = panelOf(page);
    const reset = (name: RegExp | string) =>
      panel.getByRole('button', { name, exact: true }).click();

    // Passed through with nothing typed: nothing is set.
    for (const name of ['Exposure', 'Highlights', 'Vignette', 'Clarity']) {
      await numberOf(page, name).focus();
      await page.keyboard.press('Tab');
    }
    expect(await stepsOf(page)).toEqual([]);
    // A drag, its layer added by the first move of it.
    await dragSlider(page, 'Exposure', 0.8);
    await expect
      .poll(async () => Number(await numberOf(page, 'Exposure').inputValue()))
      .toBeGreaterThan(40);
    await undoOnce(page);
    await expect.poll(() => stepsOf(page)).toEqual([]);

    // The vignette starts at none, whatever is moved first.
    const plain = await exported(page);
    await fill(page, 'Vignette size', 20);
    await becomes(page, 'layer:vignette', 'size').toBe(20);
    expect(await valuesOf(page, 'layer:vignette')).toMatchObject({ amount: 0 });
    expect((await exported(page)).base64).toBe(plain.base64);
    await expect(numberOf(page, 'Vignette')).toHaveValue('0');
    await expect(
      panel.getByRole('button', { name: 'Reset vignette', exact: true }),
    ).toHaveCount(0);
    await fill(page, 'Vignette', -40);
    await becomes(page, 'layer:vignette', 'amount').toBe(-40);
    await reset('Reset vignette');
    await becomes(page, 'layer:vignette', 'amount').toBe(0);
    await fill(page, 'Vignette', -40);
    await fill(page, 'Dehaze', 12);
    await fill(page, 'Contrast', 9);
    await becomes(page, 'layer:adjust', 'contrast').toBe(9);

    let before = await documentOf(page);
    await reset('Reset effects settings');
    await becomes(page, 'layer:vignette', 'amount').toBe(0);
    await expect(numberOf(page, 'Dehaze')).toHaveValue('0');
    await expect(numberOf(page, 'Contrast')).toHaveValue('9');
    await undoOnce(page);
    await expect.poll(() => documentOf(page)).toBe(before);

    before = await documentOf(page);
    await reset('Reset values');
    await expect.poll(() => stepsOf(page)).toEqual([]);
    await undoOnce(page);
    await expect.poll(() => documentOf(page)).toBe(before);
  });

  test('is the same picture whatever is moved first', async ({ page }) => {
    await page.goto('/');
    const values: [string, number][] = [
      ['Vignette', -45],
      ['Red primary hue', 30],
      ['Dehaze', 25],
      ['Highlights', -60],
      ['Exposure', 20],
    ];
    await open(page, strongScene());
    const pictures: string[] = [];
    for (const order of [values, values.toReversed()]) {
      await openEvery(page);
      for (const [name, value] of order) await fill(page, name, value);
      await becomes(page, 'layer:adjust', 'exposure').toBe(20);
      await becomes(page, 'layer:vignette', 'amount').toBe(-45);
      expect((await stepsOf(page)).map(({ toolId }) => toolId)).toEqual([
        'layer:adjust',
        'layer:tone',
        'layer:presence',
        'layer:calibration',
        'layer:vignette',
      ]);
      pictures.push((await exported(page)).base64);
      await panelOf(page).getByRole('button', { name: 'Reset values' }).click();
      await expect.poll(() => stepsOf(page)).toEqual([]);
    }
    expect(pictures[1]).toBe(pictures[0]);
  });

  test('leaves alone what is laid over: a second of the same, and one with a mask', async ({
    page,
  }) => {
    await page.goto('/');
    await open(page, roomPhoto());
    // A local adjustment, right on the photo: not its own exposure.
    await addLayer(page, 'layer:adjust', { mask: 'linear', exposure: 70 });
    await pickStep(page, 'source');
    await openValues(page);
    await expect(numberOf(page, 'Exposure')).toHaveValue('0');
    await fill(page, 'Exposure', 20);
    await expect
      .poll(async () =>
        (await stepsOf(page)).map(({ values }) => values?.exposure),
      )
      .toEqual(expect.arrayContaining([20, 70]));

    // Over a text, from the Add sheet: a layer of its own, its values shown.
    await put(page, 'layer:text');
    await addByTyping(page, 'brightness');
    const { selectionBar, layerRows } = ui(page);
    const second = selectionBar.getByRole('region', {
      name: 'Brightness & color',
    });
    await second.getByRole('spinbutton', { name: 'Exposure' }).fill('-35');
    await layerRows.last().getByRole('button').first().click();
    await expect(numberOf(page, 'Exposure')).toHaveValue('20');

    const laid = async () =>
      (await stepsOf(page))
        .filter(({ values }) => values?.exposure === -35)
        .map(({ values }) => values);
    await expect.poll(laid).toHaveLength(1);
    const as = JSON.stringify(await laid());
    await ui(page).column.locator('[data-feature="auto-settings"]').click();
    await expect(numberOf(page, 'Exposure')).not.toHaveValue('20');
    expect(JSON.stringify(await laid())).toBe(as);
    await panelOf(page).getByRole('button', { name: 'Reset values' }).click();
    await expect(numberOf(page, 'Exposure')).toHaveValue('0');
    expect(JSON.stringify(await laid())).toBe(as);
  });

  test('with a layer of its own hidden or locked changes nothing, says so once, and turns it back on', async ({
    page,
  }) => {
    await page.goto('/');
    await open(page, roomPhoto());
    await openValues(page);
    await fill(page, 'Highlights', 25);
    await fill(page, 'Exposure', 10);
    await becomes(page, 'layer:adjust', 'exposure').toBe(10);
    const steps = (await stepsOf(page)) as {
      stepId?: string;
      toolId: string;
    }[];
    const idOf = (toolId: string) =>
      steps.find((each) => each.toolId === toolId)?.stepId;
    await call(page, 'set_hidden', {
      photoId: null,
      id: idOf('layer:tone'),
      hidden: true,
    });
    await call(page, 'layer', {
      photoId: null,
      id: idOf('layer:adjust'),
      action: 'lock',
    });
    const note = panelOf(page).locator('[data-held]');
    await expect(note).toHaveCount(1);
    await expect(note).toContainText('Highlights & shadows');
    await expect(note).toContainText('Brightness & color');
    const before = await documentOf(page);
    await fill(page, 'Highlights', 60);
    await numberOf(page, 'Highlights').blur();
    await expect(numberOf(page, 'Highlights')).toHaveValue('25');
    await dragSlider(page, 'Exposure', 0.9);
    await expect(numberOf(page, 'Exposure')).toHaveValue('10');
    await ui(page).column.locator('[data-feature="auto-settings"]').click();
    await panelOf(page)
      .getByRole('button', { name: 'Auto white balance' })
      .click();
    await panelOf(page).getByRole('button', { name: 'Reset values' }).click();
    // The dropper too: it goes back, and the panel says why.
    await press(page, 'w');
    await expect(dropper(page)).toBeVisible();
    await pickAt(page, [0.5, 0.5]);
    await expect(dropper(page)).toHaveCount(0);
    expect(await documentOf(page)).toBe(before);
    await expect(note).toHaveCount(1);
    await expect(note).toBeInViewport();
    await expect(page.locator('[data-slot="toast"]')).toHaveCount(0);

    await note.getByRole('button', { name: 'Turn back on' }).click();
    await expect(note).toHaveCount(0);
    await fill(page, 'Highlights', 60);
    await becomes(page, 'layer:tone', 'highlights').toBe(60);
    await undoOnce(page);
    await undoOnce(page);
    await expect.poll(() => documentOf(page)).toBe(before);
  });

  test('sets what an agent would: the same values, the same file', async ({
    page,
  }) => {
    await page.goto('/');
    await open(page, strongScene());
    await openEvery(page);
    const set: [string, string, string, number][] = [
      ['Exposure', 'layer:adjust', 'exposure', 14],
      ['Contrast', 'layer:adjust', 'contrast', 10],
      ['Temperature', 'layer:adjust', 'temperature', 18],
      ['Vibrance', 'layer:adjust', 'vibrance', 22],
      ['Highlights', 'layer:tone', 'highlights', -40],
      ['Shadows', 'layer:tone', 'shadows', 25],
      ['Clarity', 'layer:presence', 'clarity', 20],
      ['Green primary hue', 'layer:calibration', 'greenHue', -15],
      ['Vignette', 'layer:vignette', 'amount', -25],
    ];
    for (const [name, , , value] of set) await fill(page, name, value);
    await becomes(page, 'layer:vignette', 'amount').toBe(-25);
    const mine = await exported(page);
    await panelOf(page).getByRole('button', { name: 'Reset values' }).click();
    await expect.poll(() => stepsOf(page)).toEqual([]);
    for (const toolId of new Set(set.map(([, toolId]) => toolId))) {
      await addLayer(
        page,
        toolId,
        Object.fromEntries(
          set.flatMap(([, of, key, value]) =>
            of === toolId ? [[key, value]] : [],
          ),
        ),
      );
    }
    expect((await exported(page)).base64).toBe(mine.base64);
  });
});

test.describe('a RAW', () => {
  /** A dim room with two lights: one bright, one nearly at the sensor's end. */
  const [w, h] = [200, 120];
  const room = (x: number, y: number): [number, number, number] => {
    const v =
      x >= 20 && x < 27 && y >= 20 && y < 27
        ? 0.85
        : x >= 60 && x < 67 && y >= 20 && y < 27
          ? 0.97
          : 0.02 + (0.28 * x) / w;
    return [v, v, v];
  };
  const values = Array.from({ length: w * h }, (_, i) =>
    room(i % w, Math.floor(i / w)).map((v) => Math.round(v * 65535)),
  ).flat();
  const lamps: Point[] = [
    [23.5 / w, 23.5 / h],
    [63.5 / w, 23.5 / h],
  ];

  test('exposure brings back what was pressed to white, with no layer to add; highlights are the photo’s', async ({
    page,
  }) => {
    await standInLibRaw(page, w, h, values);
    await page.goto('/');
    await open(page, RAW);
    const apart = async () => {
      const [a, b] = await colorsAt(page, lamps);
      return Math.abs(a[0] - b[0]);
    };
    expect(await apart()).toBeLessThanOrEqual(1);
    expect(await stepsOf(page)).toEqual([]);
    await openValues(page);
    // Its first drag, the RAW's step added by it: one undo.
    await ready(page);
    await dragSlider(page, 'Exposure', 0.3);
    await expect
      .poll(async () => (await stepsOf(page)).map(({ toolId }) => toolId))
      .toEqual(['layer:raw']);
    await undoOnce(page);
    await expect.poll(() => stepsOf(page)).toEqual([]);

    await fill(page, 'Exposure', -2);
    await becomes(page, 'layer:raw', 'exposure').toBe(-2);
    expect(await apart()).toBeGreaterThanOrEqual(10);
    await undoOnce(page);

    // Highlights both ways, on the picture: a bright wall moves.
    const wall: Point = [0.75, 0.8];
    const [[before]] = await colorsAt(page, [wall]);
    expect(before).toBeGreaterThanOrEqual(200);
    expect(before).toBeLessThanOrEqual(225);
    for (const value of [-100, 100]) {
      await fill(page, 'Highlights', value);
      await becomes(page, 'layer:tone', 'highlights').toBe(value);
      const [[after]] = await colorsAt(page, [wall]);
      expect((after - before) * Math.sign(value)).toBeGreaterThan(10);
    }
    expect((await stepsOf(page)).map(({ toolId }) => toolId)).toEqual([
      'layer:tone',
    ]);
  });

  test('Auto shows all it set, takes a value left elsewhere with it, and twice is the same', async ({
    page,
  }) => {
    await standInLibRaw(page, W, H, values16(light));
    await page.goto('/');
    for (const file of [roomPhoto(), RAW]) {
      const raw = file === RAW;
      if (raw) await page.goto('/');
      await open(page, file);
      await openValues(page);
      const auto = ui(page).column.locator('[data-feature="auto-settings"]');
      if (raw) {
        // As an old work, or a photo's settings synced, left it.
        await addLayer(page, 'layer:adjust', { exposure: 30 });
        await pickPhoto(page);
        const second = panelOf(page).locator('[data-second="exposure"]');
        await expect(second).toContainText('30');
        await second.getByRole('button').click();
        await expect(second).toHaveCount(0);
        expect(
          (await valuesOf(page, 'layer:adjust'))?.exposure,
        ).toBeUndefined();
        await undoOnce(page);
        await expect(second).toContainText('30');
      }
      if (raw) await ready(page);
      const before = await documentOf(page);
      await auto.click();
      await expect.poll(() => documentOf(page)).not.toBe(before);
      const shown = async () => {
        const all: Record<string, number> = {};
        for (const [name, toolId, key] of Object.values(
          raw ? RAW_GROUPS : GROUPS,
        )
          .slice(0, 2)
          .flat()) {
          const value = Number(await numberOf(page, name).inputValue());
          expect(value, name).toBe((await valuesOf(page, toolId))?.[key] ?? 0);
          all[name] = value;
        }
        return all;
      };
      const first = await shown();
      expect(Object.values(first).filter(Boolean).length).toBeGreaterThan(4);
      if (raw) {
        expect(await valuesOf(page, 'layer:raw')).toHaveProperty('exposure');
        expect((await valuesOf(page, 'layer:adjust'))?.exposure ?? 0).toBe(0);
        await expect(panelOf(page).locator('[data-second]')).toHaveCount(0);
      }
      // One undo, the value left elsewhere back with it.
      await undoOnce(page);
      await expect.poll(() => documentOf(page)).toBe(before);
      await auto.click();
      await expect.poll(() => documentOf(page)).not.toBe(before);
      const once = await documentOf(page);
      await auto.click();
      await expect(auto).toHaveAttribute('aria-busy', 'false');
      expect(await documentOf(page)).toBe(once);
    }
  });

  test('while its camera data is read the rest works, and what was read is kept', async ({
    page,
  }) => {
    let go = () => {};
    const held = new Promise<void>((resolve) => {
      go = resolve;
    });
    let decodes = 0;
    await standInLibRaw(page, W, H, values16(light), async (decode) => {
      decodes = decode;
      if (decode === 2) await held;
      return undefined;
    });
    await page.goto('/');
    await open(page, RAW);
    await openValues(page);
    const panel = panelOf(page);
    await expect(panel.getByText('Reading the camera’s data')).toBeVisible();
    for (const key of ['exposure', 'temperature', 'tint']) {
      expect(await waits(page, key), key).toBe(true);
    }
    await fill(page, 'Contrast', 20);
    await becomes(page, 'layer:adjust', 'contrast').toBe(20);
    await addLayer(page, 'layer:crop', {
      area: { x: 0.1, y: 0.1, width: 0.6, height: 0.7 },
    });
    await addLayer(page, 'layer:transform', { rotate: 90 });
    await pickStep(page, 'source');
    await expect(panel.getByText('Reading the camera’s data')).toBeVisible();
    go();
    await ready(page);
    await expect(panel.getByText('Reading the camera’s data')).toHaveCount(0);
    await fill(page, 'Exposure', -1);
    await becomes(page, 'layer:raw', 'exposure').toBe(-1);
    expect((await stepsOf(page)).map(({ toolId }) => toolId)).toEqual([
      'layer:raw',
      'layer:crop',
      'layer:transform',
      'layer:adjust',
    ]);
    expect(decodes).toBe(2);
  });

  test('not read: why, no value moved on the wrong picture, and another try goes on', async ({
    page,
  }) => {
    await standInLibRaw(page, W, H, values16(light), async (decode) =>
      decode === 2 ? 'fail' : undefined,
    );
    await page.goto('/');
    await open(page, RAW);
    await openValues(page);
    const why = panelOf(page).getByRole('alert');
    await expect(why).toContainText('couldn’t be read');
    expect(await waits(page, 'exposure')).toBe(true);
    await fill(page, 'Contrast', 5);
    expect(await valuesOf(page, 'layer:raw')).toBeUndefined();
    await why.getByRole('button', { name: 'Try again' }).click();
    await expect(why).toHaveCount(0);
    await ready(page);
    await fill(page, 'Exposure', 1);
    await becomes(page, 'layer:raw', 'exposure').toBe(1);
  });

  /** Shows an open photo, as its thumbnail does. */
  const show = (page: Page, photoId: string) =>
    call(page, 'show', { what: 'photo', photoId });
  test('under a cutout, no model runs while a value is dragged; once it rests, as for one value typed', async ({
    page,
  }) => {
    // Each run of the model holds its thread, and says when it starts.
    await stubCutoutModel(page, { hold: 20 });
    let runs = 0;
    page.context().on('request', (request) => {
      if (request.url().endsWith('/started')) runs++;
    });
    await standInLibRaw(page, W, H, values16(light));
    await page.goto('/');
    await open(page, RAW);
    await openValues(page);
    await ready(page);
    await fill(page, 'Exposure', -0.5);
    await becomes(page, 'layer:raw', 'exposure').toBe(-0.5);
    await addLayer(page, 'layer:cutout');
    await pickStep(page, 'source');
    await exported(page);
    let before = runs;
    await fill(page, 'Exposure', -0.6);
    await becomes(page, 'layer:raw', 'exposure').toBe(-0.6);
    await exported(page);
    const once = runs - before;
    expect(once).toBeGreaterThan(0);

    before = runs;
    await dragSlider(page, 'Exposure', 0.7, { up: false, steps: 20 });
    expect(runs).toBe(before);
    await page.mouse.up();
    await expect.poll(() => runs).toBeGreaterThan(before);
    await exported(page);
    expect(runs - before).toBe(once);

    // What is over the cutout follows, and runs nothing.
    before = runs;
    await fill(page, 'Contrast', 20);
    await becomes(page, 'layer:adjust', 'contrast').toBe(20);
    await exported(page);
    expect((await stepsOf(page)).map(({ toolId }) => toolId)).toEqual([
      'layer:raw',
      'layer:cutout',
      'layer:adjust',
    ]);
    expect(runs).toBe(before);
  });

  const raws = (count: number) =>
    Array.from({ length: count }, (_, i) => ({
      ...RAW,
      name: `scene-${i + 1}.arw`,
      buffer: Buffer.from(`not really a raw, ${i}`),
    }));

  test('the last three looked at are kept, a fourth lets the first go', async ({
    page,
  }) => {
    let decodes = 0;
    await standInLibRaw(page, W, H, values16(light), async (decode) => {
      decodes = decode;
      return undefined;
    });
    await page.goto('/');
    await openWithPicker(page, raws(4));
    const ids = (await photos(page)).map(({ photoId }) => photoId);
    await openValues(page);
    await ready(page);
    for (const id of ids) {
      await show(page, id);
      await ready(page);
    }
    // Each opened, each read once.
    await expect.poll(() => decodes).toBeLessThanOrEqual(9);
    const read = decodes;
    for (const id of [ids[2], ids[1], ids[3]]) {
      await show(page, id);
      await ready(page);
    }
    expect(decodes).toBe(read);
    await show(page, ids[0]);
    await ready(page);
    expect(decodes).toBe(read + 1);
  });

  test('one left before its turn isn’t read; one Auto waits for is, and gets its values', async ({
    page,
  }) => {
    let go = () => {};
    const held = new Promise<void>((resolve) => {
      go = resolve;
    });
    let decodes = 0;
    await standInLibRaw(page, W, H, values16(light), async (decode) => {
      decodes = decode;
      if (decode === 4) await held;
      return undefined;
    });
    await page.goto('/');
    await openWithPicker(page, raws(3));
    await openValues(page);
    const shown = async () => {
      const { showing } = (await call(page, 'get_workspace', {}, 'ask')) as {
        showing: { photoId?: string };
      };
      return showing.photoId;
    };
    const ids = (await photos(page)).map(({ photoId }) => photoId);
    // The one on screen is being read, and held there.
    await expect.poll(() => decodes).toBe(4);
    const first = await shown();
    const [second, third] = ids.filter((id) => id !== first);
    await show(page, second);
    await expect(
      panelOf(page).getByText('Reading the camera’s data'),
    ).toBeVisible();
    await ui(page).column.locator('[data-feature="auto-settings"]').click();
    await show(page, third);
    await settle(page);
    await show(page, String(first));
    go();
    await ready(page);
    await expect
      .poll(() => valuesOf(page, 'layer:raw', second))
      .toHaveProperty('exposure');
    // Three opened, two read: the third nobody waited for.
    expect(decodes).toBe(5);
    expect(await valuesOf(page, 'layer:raw', third)).toBeUndefined();
  });

  test('sets what an agent would on it: the same values, the same file', async ({
    page,
  }) => {
    await standInLibRaw(page, W, H, values16(light));
    await page.goto('/');
    await open(page, RAW);
    await openValues(page);
    await fill(page, 'Exposure', -0.75);
    await fill(page, 'Temperature', -30);
    await fill(page, 'Highlights', -35);
    await fill(page, 'Contrast', 15);
    await becomes(page, 'layer:adjust', 'contrast').toBe(15);
    const mine = await exported(page);
    await page.goto('/');
    await open(page, RAW);
    await addLayer(page, 'layer:raw', { exposure: -0.75, temperature: -30 });
    await addLayer(page, 'layer:adjust', { contrast: 15 });
    await addLayer(page, 'layer:tone', { highlights: -35 });
    expect((await exported(page)).base64).toBe(mine.base64);
  });
});

/** The photo itself, from the bottom of its layers. */
const pickPhoto = (page: Page) =>
  ui(page).layerRows.last().getByRole('button').first().click();

test.describe('the white balance dropper', () => {
  const inHand = (page: Page) =>
    expect(dropper(page), 'the dropper in hand').toBeVisible();
  const putDown = (page: Page) =>
    expect(dropper(page), 'the dropper put down').toHaveCount(0);

  test('makes gray what it is pressed on, and goes back; an agent gets the same', async ({
    page,
  }) => {
    await standInLibRaw(page, W, H, values16(light));
    for (const file of [roomPhoto(), RAW]) {
      await page.goto('/');
      await open(page, file);
      await openValues(page);
      const tool = file === RAW ? 'layer:raw' : 'layer:adjust';
      await fill(page, 'Contrast', 30);
      await panelOf(page)
        .getByRole('combobox', { name: 'Profile' })
        .selectOption('vivid');
      await becomes(page, 'layer:adjust', 'profile').toBe('vivid');
      const before = await documentOf(page);
      const place: Point = [0.275, 0.375];
      await press(page, 'w');
      await inHand(page);
      expect(spread(await readAt(page, place))).toBeGreaterThan(20);
      await pickAt(page, place);
      await putDown(page);
      const { temperature, tint } = (await valuesOf(page, tool)) ?? {};
      expect(Number(temperature)).toBeLessThan(-10);
      const [gray] = await colorsAt(page, [place]);
      expect(spread(gray)).toBeLessThanOrEqual(3);
      // Held there again, the loupe says so.
      await takeDropper(page);
      await inHand(page);
      expect(spread(await readAt(page, place))).toBeLessThanOrEqual(3);
      await page.keyboard.press('Escape');
      await putDown(page);

      await undoOnce(page);
      await expect.poll(() => documentOf(page)).toBe(before);
      await call(page, 'pick_white_balance', {
        photoId: null,
        at: { x: place[0], y: place[1] },
      });
      expect(await valuesOf(page, tool)).toMatchObject({ temperature, tint });
    }
  });

  test('reads the photo where it is pressed: cropped, turned, close up and under a text', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await page.goto('/');
    await open(page, roomPhoto());
    await openValues(page);
    const pickCard = async (what: string) => {
      const place = await placeOf(page, CARD);
      await press(page, 'w');
      await inHand(page);
      await pickAt(page, place);
      await putDown(page);
      const [gray] = await colorsAt(page, [place]);
      expect(spread(gray), what).toBeLessThanOrEqual(3);
      await undoOnce(page);
      await expect
        .poll(async () => (await valuesOf(page, 'layer:adjust')) ?? null)
        .toBeNull();
    };
    const { stepId: crop } = await addLayer(page, 'layer:crop', {
      area: { x: 0.1, y: 0.1, width: 0.6, height: 0.7 },
    });
    await pickCard('cropped');
    for (const turn of [{ angle: 7 }, { rotate: 90 }]) {
      const { stepId } = await addLayer(page, 'layer:transform', turn);
      await pickCard(JSON.stringify(turn));
      await call(page, 'remove', { photoId: null, id: stepId });
    }
    await call(page, 'remove', { photoId: null, id: crop });

    // Close up, round the card.
    const card = await onPhoto(page, 0.275, 0.375);
    await page.mouse.move(card.x, card.y);
    await page.keyboard.down('Control');
    const width = async () => (await ui(page).stage.boundingBox())?.width ?? 0;
    const fits = await width();
    for (let i = 0; i < 40 && (await width()) < fits * 4; i++) {
      await page.mouse.wheel(0, -60);
      await settle(page);
    }
    await page.keyboard.up('Control');
    expect(await width()).toBeGreaterThanOrEqual(fits * 4);
    await pickCard('close up');
    await page.keyboard.press('ControlOrMeta+0');
    await settle(page);

    // A text over the card, selected: it stays so, the column the photo's.
    const place = await placeOf(page, CARD);
    await put(page, 'layer:text', { ...boxAt(0.1, 0.2, 0.5) });
    const { selectionBar } = ui(page);
    await expect(selectionBar).toHaveAttribute('data-bar', 'text');
    await press(page, 'w');
    await inHand(page);
    await expect(selectionBar).toHaveAttribute('data-bar', 'photo');
    await pickAt(page, place);
    await putDown(page);
    await expect(selectionBar).toHaveAttribute('data-bar', 'text');
    const [text] = (await steps(page)).filter(
      ({ toolId }) => toolId === 'layer:text',
    );
    await call(page, 'set_hidden', {
      photoId: null,
      id: text.stepId,
      hidden: true,
    });
    const [gray] = await colorsAt(page, [place]);
    expect(spread(gray)).toBeLessThanOrEqual(3);
  });

  test('says why where there is no telling, goes as far as it can, and Escape changes nothing', async ({
    page,
  }) => {
    await page.goto('/');
    // A clipped, a black, a candle's and a warm strip.
    await open(page, {
      name: 'strips.png',
      mimeType: 'image/png',
      buffer: pixelPng(400, 200, (x) =>
        x < 100
          ? [255, 240, 200]
          : x < 200
            ? [4, 4, 3]
            : x < 300
              ? [240, 170, 70]
              : [150, 138, 124],
      ),
    });
    await openValues(page);
    await press(page, 'w');
    await inHand(page);
    await pickAt(page, [0.12, 0.5]);
    await expect(page.getByText('Too bright to read its color')).toBeVisible();
    // Still in hand, for another place.
    await inHand(page);
    await pickAt(page, [0.37, 0.5]);
    await expect(page.getByText('Too dark to read its color')).toBeVisible();
    expect(await stepsOf(page)).toEqual([]);
    await page.keyboard.press('Escape');
    await putDown(page);
    expect(await stepsOf(page)).toEqual([]);

    await press(page, 'w');
    await inHand(page);
    await pickAt(page, [0.62, 0.5]);
    await putDown(page);
    await becomes(page, 'layer:adjust', 'temperature').toBe(-100);
    await expect(
      page.getByText('Some of the color cast is left'),
    ).toBeVisible();
    // One layer, its own.
    expect(await stepsOf(page)).toHaveLength(1);
  });

  test('works by the keys: W, the arrows, Enter', async ({ page }) => {
    await page.goto('/');
    await open(page, roomPhoto());
    await openValues(page);
    await press(page, 'w');
    await expect(dropper(page)).toBeFocused();
    await page.keyboard.press('ArrowLeft');
    await expect(loupe(page)).toBeVisible();
    const before = await loupeColor(page);
    for (let i = 0; i < 11; i++) await page.keyboard.press('Shift+ArrowLeft');
    for (let i = 0; i < 6; i++) await page.keyboard.press('Shift+ArrowUp');
    await expect.poll(() => loupeColor(page)).toEqual([...CARD]);
    expect(before).not.toEqual([...CARD]);
    await page.keyboard.press('Enter');
    await expect(dropper(page)).toHaveCount(0);
    await expect
      .poll(async () =>
        Number((await valuesOf(page, 'layer:adjust'))?.temperature),
      )
      .toBeLessThan(-20);
  });
});

/** The windows of S-01's table, and the smallest the app has. */
const WINDOWS = [
  [1440, 900],
  [1280, 800],
  [1024, 768],
  [800, 600],
  [820, 1180],
  [360, 560],
] as const;

for (const [language, path] of [
  ['English', '/'],
  ['Korean', '/ko'],
] as const) {
  for (const theme of ['light', 'dark'] as const) {
    test(`every group open fits every window, the photo where it was: ${language}, ${theme}`, async ({
      page,
    }) => {
      test.setTimeout(90_000);
      await page.emulateMedia({ colorScheme: theme });
      await standInLibRaw(page, W, H, values16(light));
      const korean = language === 'Korean';
      for (const file of [photo('photo.png', 640, 400), RAW]) {
        await page.goto(path);
        await open(page, file);
        for (const [width, height] of WINDOWS) {
          await page.setViewportSize({ width, height });
          await settle(page);
          const column = await openValues(page);
          const at = await ui(page).stage.boundingBox();
          await openEvery(page, korean);
          // Changed, each with its reset beside it.
          await panelOf(page)
            .getByRole('spinbutton', {
              name: korean ? '대비' : 'Contrast',
              exact: true,
            })
            .fill('-100');
          const where = `${language}, ${theme}, ${file.name}, ${width}×${height}`;
          const bar = column.locator('[data-bar]');
          expect(await misplaced(bar), where).toEqual([]);
          expect(await cutValues(bar), where).toEqual([]);
          expect(await wrappedLabels(page), where).toEqual([]);
          await expectNoCutText(page, where);
          await expectNoHorizontalOverflow(page);
          expect(await ui(page).stage.boundingBox(), where).toEqual(at);
          await press(page, 'w');
          await expect(dropper(page)).toBeVisible();
          expect(await ui(page).stage.boundingBox(), where).toEqual(at);
          // On a phone the sheet goes first, then the tool.
          if (width < 640) await page.keyboard.press('Escape');
          await page.keyboard.press('Escape');
          await expect(dropper(page), where).toHaveCount(0);
        }
      }
    });
  }
}

test('what stands out of a group’s box shows whole: a changed value’s line, the ring of its name', async ({
  page,
}) => {
  await page.goto('/');
  await open(page, roomPhoto());
  await openValues(page);
  await fill(page, 'Temperature', 20);
  const color = panelOf(page).getByRole('region', {
    name: 'Color',
    exact: true,
  });
  /** Colors on the screen, `by` px from the top left of what is looked at. */
  const drawnAt = async (what: Locator, by: Point[]) => {
    const box = await what.boundingBox();
    const size = page.viewportSize();
    if (!box || !size) throw new Error('not laid out');
    const base64 = (await page.screenshot()).toString('base64');
    const places = by.map(
      ([x, y]): Point => [(box.x + x) / size.width, (box.y + y) / size.height],
    );
    const file = { base64, mimeType: 'image/png' };
    return (await decode(page, file, places)).pixels;
  };
  const line = panelOf(page).locator('[data-changed="temperature"]');
  await line.scrollIntoViewIfNeeded();
  // 8 px to the left of the row: blue, not the column's own gray.
  const [on, beside] = await drawnAt(line, [
    [1, 10],
    [6, 10],
  ]);
  expect(spread(on.slice(0, 3))).toBeGreaterThan(100);
  expect(spread(beside.slice(0, 3))).toBeLessThan(10);
  // The keyboard on the name: its ring stands 3 px out on every side.
  const name = color.locator('h3 button');
  const beforeRing = await drawnAt(name, [[-2, 20]]);
  await name.focus();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Shift+Tab');
  await expect(name).toBeFocused();
  await settle(page);
  expect(await drawnAt(name, [[-2, 20]])).not.toEqual(beforeRing);
});

test('the bands of color run the way their values do, in both themes', async ({
  page,
}) => {
  for (const theme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: theme });
    await page.goto('/');
    await open(page, roomPhoto());
    await openValues(page);
    /** The mean color of an end of a value's track, as drawn. */
    const ends = async (name: string) => {
      const track = panelOf(page)
        .getByRole('group', { name, exact: true })
        .locator('[data-slot="slider-track"]');
      await track.scrollIntoViewIfNeeded();
      const shot = await track.screenshot();
      return page.evaluate(async (data) => {
        const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
        const picture = await createImageBitmap(new Blob([bytes]));
        const canvas = new OffscreenCanvas(picture.width, picture.height);
        const context = canvas.getContext('2d');
        if (!context) throw new Error('no canvas');
        context.drawImage(picture, 0, 0);
        const at = (x: number) =>
          [
            ...context.getImageData(
              Math.floor(picture.width * x),
              Math.floor(picture.height / 2),
              1,
              1,
            ).data,
          ].slice(0, 3);
        return { left: at(0.04), right: at(0.96) };
      }, shot.toString('base64'));
    };
    const warm = await ends('Temperature');
    expect(warm.left[2], theme).toBeGreaterThan(warm.left[0] + 20);
    expect(warm.right[0], theme).toBeGreaterThan(warm.right[2] + 20);
    const tint = await ends('Tint');
    expect(tint.left[1], theme).toBeGreaterThan(tint.left[0] + 20);
    expect(tint.right[0], theme).toBeGreaterThan(tint.right[1] + 20);
    for (const name of ['Vibrance', 'Saturation']) {
      const { left, right } = await ends(name);
      expect(spread(left), `${name}, ${theme}`).toBeLessThan(spread(right));
    }
  }
});
