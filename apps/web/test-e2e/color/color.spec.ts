import type { Locator, Page } from '@playwright/test';
import {
  addLayer,
  call,
  colorsAt,
  decode,
  exported,
  near,
  openImage,
  pasteFile,
  photos,
} from '../engine/agent';
import { valuesOf } from '../engine/develop';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  openOwn,
  pixelPng,
  settle,
  solidPhoto,
  test,
  ui,
  wrappedLabels,
} from '../fixtures';
import { cutValues, misplaced } from '../home/settings-panels';
import { expectAllNamed, tabTo } from '../keyboard';
import { onPhoto, openGroup, openValues, put } from '../screens/column';
import {
  allSteps,
  between,
  documentOf,
  dragUp,
  FIELDS,
  fields,
  gradingOf,
  grayButton,
  grayOf,
  hueOf,
  isGray,
  middleOf,
  mixerOf,
  onWheel,
  pickPoint,
  pointDropper,
  pointOf,
  pointsOf,
  pull,
  reachButton,
  reachOf,
  showBand,
  takePull,
  toolsOf,
  wheelOf,
} from './color';
import {
  becomes,
  fill,
  numberOf,
  open,
  openEvery,
  panelOf,
  pickProfile,
  press,
  undoOnce,
} from './develop';
import { pictureFile, shownAt } from './histogram';

/*
 * The photo's color in the column (docs/build/items/S-12.md, "완료 기준"):
 * the mixer and a color dragged on the photo, black & white, where a color
 * reaches, the colors picked, grading. The tools' presses while a picture is
 * on its way are color-press.spec.ts's; the tablet's and the phone's are
 * color.tablet.spec.ts and color.mobile.spec.ts.
 */

const BANDS = [
  'Red',
  'Orange',
  'Yellow',
  'Green',
  'Aqua',
  'Blue',
  'Purple',
  'Magenta',
];

const lookAtPhoto = (page: Page) =>
  call(page, 'select', { photoId: null, id: 'source', same: null });

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

test.describe('the mixer', () => {
  test('has eight colors of three values each, marked while changed, put back alone and together', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await open(page, fields());
    await openGroup(page, 'Color mixer');
    let value = 0;
    for (const band of BANDS) {
      await showBand(page, band);
      for (const of of ['hue', 'saturation', 'luminance']) {
        value += 1;
        await fill(page, `${band} ${of}`, value);
        const key = `${band.toLowerCase()}${of[0].toUpperCase()}${of.slice(1)}`;
        await becomes(page, 'layer:mixer', key).toBe(value);
      }
      await expect(
        mixerOf(page).getByRole('button', { name: `${band}, changed` }),
      ).toBeVisible();
    }
    expect(
      Object.keys((await valuesOf(page, 'layer:mixer')) ?? {}),
    ).toHaveLength(24);
    const all = await documentOf(page);
    await mixerOf(page)
      .getByRole('button', { name: 'Reset magenta hue' })
      .click();
    await becomes(page, 'layer:mixer', 'magentaHue').toBeUndefined();
    await undoOnce(page);
    await expect.poll(() => documentOf(page)).toBe(all);
    await panelOf(page)
      .getByRole('button', { name: 'Reset color mixer settings' })
      .click();
    await expect.poll(() => valuesOf(page, 'layer:mixer')).toEqual({});
    await expect(
      mixerOf(page).getByRole('button', { name: /, changed$/ }),
    ).toHaveCount(0);
    await undoOnce(page);
    await expect.poll(() => documentOf(page)).toBe(all);
  });

  test('a color dragged on the photo moves its value, two between them by their shares, one undo', async ({
    page,
  }) => {
    await open(page, fields());
    await openGroup(page, 'Color mixer');
    await takePull(page);
    const [before] = await colorsAt(page, [FIELDS.blue.at]);
    await dragUp(page, FIELDS.blue.at, -40, { release: false });
    // The column goes to that color, and its value with the hand.
    await expect(numberOf(page, 'Blue saturation')).toHaveValue('-40');
    await expect(
      mixerOf(page).locator('[data-band="blue"][data-moving]'),
    ).toBeVisible();
    await page.mouse.up();
    await expect(mixerOf(page).locator('[data-moving]')).toHaveCount(0);
    expect(await valuesOf(page, 'layer:mixer')).toEqual({
      blueSaturation: -40,
    });
    const [duller, pink] = await colorsAt(page, [
      FIELDS.blue.at,
      FIELDS.pink.at,
    ]);
    expect(duller[2] - duller[0]).toBeLessThan((before[2] - before[0]) * 0.7);
    expect(pink).toEqual(FIELDS.pink.color);
    await undoOnce(page);
    await expect.poll(() => toolsOf(page)).toEqual([]);

    // Halfway between two: each by 30 × ½ ÷ (¼ + ¼).
    await dragUp(page, FIELDS.pink.at, -30);
    expect(await valuesOf(page, 'layer:mixer')).toEqual({
      magentaSaturation: -30,
      redSaturation: -30,
    });
    // Another thing of the same colors; one at its end stops there.
    await mixerOf(page).getByRole('button', { name: 'Luminance' }).click();
    await showBand(page, 'Aqua');
    await fill(page, 'Aqua luminance', 90);
    await dragUp(page, FIELDS.sky.at, 25, { release: false });
    await expect(mixerOf(page).locator('[data-moving]')).toHaveCount(2);
    await page.mouse.up();
    expect(await valuesOf(page, 'layer:mixer')).toMatchObject({
      aquaLuminance: 100,
      blueLuminance: 25,
    });
    // Escape puts back the drag alone, and the tool stays for the next.
    const kept = await documentOf(page);
    await dragUp(page, FIELDS.green.at, 40, { release: false });
    await expect(numberOf(page, 'Green luminance')).toHaveValue('40');
    await page.keyboard.press('Escape');
    await page.mouse.up();
    await expect.poll(() => documentOf(page)).toBe(kept);
    await expect(pull(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(pull(page)).toHaveCount(0);
  });

  test('a color under a shape, on the photo cropped, turned and close up, in a mixer selected', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await open(page, fields());
    await addLayer(page, 'layer:transform', { rotate: 90 });
    await addLayer(page, 'layer:crop', {
      aspect: 'free',
      area: { x: 0.05, y: 0.05, width: 0.9, height: 0.9 },
    });
    // The photo's own is there too: it stays as it is.
    await addLayer(page, 'layer:mixer', { redHue: 5 });
    await put(page, 'layer:mixer', { mask: 'linear' });
    await put(page, 'layer:shape', {
      shape: 'rect',
      fill: '#808080',
      placement: { x: 0.1, y: 0.1, width: 0.8, height: 0.8, rotation: 0 },
    });
    const laid = (await allSteps(page)).filter(
      ({ toolId }) => toolId === 'layer:mixer',
    )[1];
    await call(page, 'select', { photoId: null, id: laid.stepId, same: null });
    await openValues(page);
    await takePull(page);
    await ui(page)
      .topBar.getByRole('button', { name: /Zoom in/ })
      .click();
    await settle(page);
    // Turned a quarter: the blue field is the upper right one.
    await dragUp(page, [0.7, 0.2], -20);
    const mixers = (await allSteps(page)).filter(
      ({ toolId }) => toolId === 'layer:mixer',
    );
    expect(mixers.map(({ values }) => values)).toEqual([
      { redHue: 5 },
      { mask: 'linear', blueSaturation: -20 },
    ]);
  });

  test('by the keys a place is taken, and its slider has the arrows after', async ({
    page,
  }) => {
    await open(page, fields());
    await openGroup(page, 'Color mixer');
    await takePull(page);
    await expect(pull(page)).toBeFocused();
    // From the middle, left into the blue and up.
    await page.keyboard.press('ArrowLeft');
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press('Shift+ArrowLeft');
      await page.keyboard.press('Shift+ArrowUp');
    }
    await page.keyboard.press('Enter');
    const slider = mixerOf(page)
      .getByRole('group', { name: 'Blue saturation', exact: true })
      .getByRole('slider');
    await expect(slider).toBeFocused();
    expect(await toolsOf(page)).toEqual([]);
    await page.keyboard.press('ArrowLeft');
    await becomes(page, 'layer:mixer', 'blueSaturation').toBe(-1);
  });

  test('where there is no color nothing moves, and why is said; the profile that has none can be left', async ({
    page,
  }) => {
    await open(page, fields());
    await openGroup(page, 'Color mixer');
    await takePull(page);
    await dragUp(page, FIELDS.gray.at, 40);
    await expect(
      page.getByText('There is hardly any color there'),
    ).toBeVisible();
    expect(await toolsOf(page)).toEqual([]);

    await pickProfile(page, 'Monochrome');
    await openGroup(page, 'Point color');
    await expect(ui(page).column.locator('[data-colorless]')).toHaveCount(2);
    // The grid took its place in the hand.
    await takePull(page);
    const gray = await documentOf(page);
    await dragUp(page, FIELDS.blue.at, 40);
    await expect(
      page.getByText('Pick another profile, on the line of Light.'),
    ).toBeVisible();
    expect(await documentOf(page)).toBe(gray);
    // Not all of it: some color is left, and it is moved.
    await fill(page, 'Profile amount', 60);
    await expect(ui(page).column.locator('[data-colorless]')).toHaveCount(0);
    await fill(page, 'Profile amount', 100);
    await ui(page)
      .column.getByRole('button', { name: 'Use the Standard profile' })
      .first()
      .click();
    await becomes(page, 'layer:adjust', 'profile').toBeUndefined();
    await expect(ui(page).column.locator('[data-colorless]')).toHaveCount(0);
    await undoOnce(page);
    await becomes(page, 'layer:adjust', 'profile').toBe('monochrome');
  });
});

test.describe('black and white', () => {
  test('is a button: the mixer becomes how light each color is, and back in color all is as it was', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await open(page, fields());
    await openGroup(page, 'Color mixer');
    await showBand(page, 'Blue');
    await fill(page, 'Blue saturation', -30);
    await pickPoint(page, FIELDS.skin.at);
    await fill(page, 'Lightness shift', -60);
    await expect.poll(() => toolsOf(page)).toEqual(['mixer', 'point-color']);
    const inColor = await documentOf(page);
    const colorFile = (await exported(page)).base64;

    await grayButton(page).click();
    await expect(grayButton(page)).toHaveAttribute('aria-pressed', 'true');
    await expect(
      panelOf(page).getByRole('region', { name: 'Black & white mixer' }),
    ).toBeVisible();
    await expect(mixerOf(page)).toHaveCount(0);
    await expect(grayOf(page).getByRole('spinbutton')).toHaveCount(6);
    // Dragged on the photo: only how light the blue is.
    await takePull(page);
    const lights = () =>
      colorsAt(
        page,
        Object.values(FIELDS).map(({ at }) => at),
      );
    const before = await lights();
    expect(before.every(isGray)).toBe(true);
    await dragUp(page, FIELDS.blue.at, 60, { release: false });
    await expect(numberOf(page, 'Blues')).toHaveValue('80');
    await expect(
      grayOf(page).locator('[data-value="blues"][data-moving]'),
    ).toBeVisible();
    await page.mouse.up();
    expect(await valuesOf(page, 'layer:black-white')).toEqual({ blues: 80 });
    const after = await lights();
    expect(after[0][0]).toBeGreaterThan(before[0][0] + 50);
    // The sky's blue is part of it; the rest stays.
    expect(after[3][0]).toBeGreaterThan(before[3][0]);
    expect([after[2], after[4], after[5]]).toEqual([
      before[2],
      before[4],
      before[5],
    ]);

    // What was set in color isn't in it, tinted or not, and is said not to be.
    const { column } = ui(page);
    await expect(column.locator('[data-grayed]')).toHaveCount(1);
    await openOwn(page);
    await expect(ui(page).layers.getByText('Off in black & white')).toHaveCount(
      2,
    );
    for (const { toolId, hidden, note } of await allSteps(page)) {
      if (toolId === 'layer:black-white') expect(hidden).toBeUndefined();
      else {
        expect(hidden, toolId).toBe(true);
        expect(note, toolId).toContain('black and white');
      }
    }
    const grayFiles: string[] = [];
    for (const tint of [false, true]) {
      if (tint) {
        await grayOf(page).getByRole('switch', { name: 'Tint' }).click();
        await expect(grayOf(page).getByRole('spinbutton')).toHaveCount(8);
      }
      grayFiles.push((await exported(page)).base64);
    }
    expect(grayFiles[0]).not.toBe(grayFiles[1]);
    // Reset, it is still gray.
    const set = await documentOf(page);
    await panelOf(page)
      .getByRole('button', { name: 'Reset black & white mixer settings' })
      .click();
    await expect.poll(() => valuesOf(page, 'layer:black-white')).toEqual({});
    await expect(grayButton(page)).toHaveAttribute('aria-pressed', 'true');
    await undoOnce(page);
    await expect.poll(() => documentOf(page)).toBe(set);

    // Back: the same file, and gray again what was set in gray.
    await grayButton(page).click();
    await expect(mixerOf(page)).toBeVisible();
    expect((await exported(page)).base64).toBe(colorFile);
    await grayButton(page).click();
    expect((await exported(page)).base64).toBe(grayFiles[1]);
    await undoOnce(page);
    await undoOnce(page);
    await expect.poll(() => documentOf(page)).toBe(set);
    // And without those colors at all, that gray.
    for (const { stepId, toolId } of await allSteps(page)) {
      if (toolId === 'layer:black-white') continue;
      await call(page, 'remove', { photoId: null, id: stepId });
    }
    expect((await exported(page)).base64).toBe(grayFiles[1]);
    expect(inColor).not.toBe(set);
  });

  test('Auto finds the same white balance and vibrance in gray as in color, whatever tints it', async ({
    page,
  }) => {
    /** A room under a warm lamp. */
    const warm = {
      name: 'warm.png',
      mimeType: 'image/png',
      buffer: pixelPng(240, 160, (x, y) => [
        90 + ((x * 3) % 120),
        70 + ((y * 2) % 110),
        40 + ((x + y) % 80),
      ]),
    };
    await open(page, warm);
    await openValues(page);
    const auto = async () => {
      await ui(page)
        .column.getByRole('button', { name: 'Auto', exact: true })
        .first()
        .click();
      await settle(page);
      await expect
        .poll(async () => (await valuesOf(page, 'layer:adjust'))?.temperature)
        .toBeDefined();
      return valuesOf(page, 'layer:adjust');
    };
    const color = await auto();
    expect(color?.temperature).toBeLessThan(-5);
    await undoOnce(page);
    await grayButton(page).click();
    await addLayer(page, 'layer:color-grading', {
      globalHue: 30,
      globalSaturation: 80,
    });
    await lookAtPhoto(page);
    expect(await auto()).toEqual(color);
  });
});

test.describe('where it reaches', () => {
  const seenColors = async (page: Page) =>
    Object.fromEntries(
      (
        await shownAt(
          page,
          Object.values(FIELDS).map(({ at }) => at),
        )
      ).map((color, i) => [Object.keys(FIELDS)[i], color]),
    );

  test('keeps the color where a mixer’s color reaches, all else gray, lifted while a value is dragged', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await open(page, fields());
    await openGroup(page, 'Color mixer');
    await showBand(page, 'Blue');
    // With its color out already it is still found: what comes in is read.
    await fill(page, 'Blue saturation', -100);
    await settle(page);
    const document = await documentOf(page);
    const file = (await exported(page)).base64;
    await reachButton(page).click();
    await expect(reachOf(page)).toBeVisible();
    const reached = await seenColors(page);
    expect(reached.blue).toEqual(FIELDS.blue.color);
    expect(reached.sky[2]).toBeGreaterThan(reached.sky[0] + 20);
    for (const name of ['pink', 'gray', 'skin', 'green'] as const) {
      expect(isGray(reached[name]), name).toBe(true);
    }
    expect(await documentOf(page)).toBe(document);
    expect((await exported(page)).base64).toBe(file);

    // Its saturation dragged: the photo is seen, and then the reach again.
    const slider = mixerOf(page).getByRole('group', {
      name: 'Blue saturation',
      exact: true,
    });
    await slider.scrollIntoViewIfNeeded();
    const thumb = await middleOf(slider.locator('[data-slot="slider-thumb"]'));
    await page.mouse.move(thumb.x, thumb.y);
    await page.mouse.down();
    await page.mouse.move(thumb.x + 200, thumb.y, { steps: 6 });
    await expect(reachOf(page)).toHaveCount(0);
    await expect
      .poll(async () => {
        const { blue, pink } = await seenColors(page);
        return blue[2] - blue[0] > 100 && !isGray(pink);
      })
      .toBe(true);
    await page.mouse.up();
    await expect(reachOf(page)).toBeVisible();

    // A color dragged on the photo: the reach is then that color's.
    await takePull(page);
    await dragUp(page, FIELDS.green.at, -30, { release: false });
    await expect(reachOf(page)).toHaveCount(0);
    await page.mouse.up();
    await expect(reachOf(page)).toBeVisible();
    await expect
      .poll(async () => (await seenColors(page)).green)
      .toEqual(FIELDS.green.color);
    expect(isGray((await seenColors(page)).blue)).toBe(true);
    await page.keyboard.press('Escape');

    // The wheel of another group: lifted too.
    await openGroup(page, 'Color grading');
    const at = await onWheel(page, 0, 20);
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    const to = await onWheel(page, 30, 90);
    await page.mouse.move(to.x, to.y, { steps: 4 });
    await expect(reachOf(page)).toHaveCount(0);
    await expect
      .poll(async () => {
        const { gray } = await seenColors(page);
        return gray[0] - gray[2];
      })
      .toBeGreaterThan(8);
    await page.mouse.up();
    await expect(reachOf(page)).toBeVisible();
    // Under the dropper every color is needed.
    await press(page, 'w');
    await expect(reachOf(page)).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(reachOf(page)).toBeVisible();
  });

  test('goes off with what it is on for: folded, black & white, another layer, another photo', async ({
    page,
  }) => {
    await open(page, fields());
    await openImage(page, solidPhoto('other.png', 60, 40, [30, 90, 200]));
    await openGroup(page, 'Color mixer');
    const on = async () => {
      await openGroup(page, 'Color mixer');
      await reachButton(page).click();
      await expect(reachOf(page)).toBeVisible();
    };
    const off = async (why: string) => {
      await expect(reachOf(page), why).toHaveCount(0);
      if (await reachButton(page).isVisible()) {
        await expect(reachButton(page), why).toHaveAttribute(
          'aria-pressed',
          'false',
        );
      }
    };
    await on();
    await panelOf(page)
      .getByRole('region', { name: 'Color mixer' })
      .locator('h3 button')
      .click();
    await off('folded');
    await on();
    await grayButton(page).click();
    await off('black & white');
    await grayButton(page).click();
    await off('in color again');
    await on();
    const text = await put(page, 'layer:text', { text: 'Hi' });
    await off('a text selected');
    await lookAtPhoto(page);
    await off('the photo again');
    await on();
    const [first] = await photos(page);
    await call(page, 'show', { what: 'photo', photoId: first.photoId });
    await off('another photo');
    // Of a mixer laid over all: seen with what is under it.
    const all = await photos(page);
    await call(page, 'show', { what: 'photo', photoId: all[1].photoId });
    await put(page, 'layer:mixer');
    await showBand(page, 'Blue');
    await reachButton(page).click();
    await expect(reachOf(page)).toBeVisible();
    expect(text.stepId).toBeTruthy();
    await call(page, 'select', { photoId: null, id: text.stepId, same: null });
    await off('from the mixer to the text');
  });

  test('a picked color’s follows its range as it is dragged without a stop', async ({
    page,
  }) => {
    // From one blue to a gray, a step at a time: more of it with each range.
    await open(page, {
      name: 'ramp.png',
      mimeType: 'image/png',
      buffer: pixelPng(400, 200, (x) => {
        const off = Math.round((x / 400) * 100);
        return [40 + off, 80 + Math.round(off / 2), 200 - off];
      }),
    });
    await pickPoint(page, [0.02, 0.5]);
    await reachButton(page).click();
    await expect(reachOf(page)).toBeVisible();
    const slider = pointOf(page).getByRole('group', {
      name: 'Range',
      exact: true,
    });
    await slider.scrollIntoViewIfNeeded();
    const track = await slider.boundingBox();
    const thumb = await middleOf(slider.locator('[data-slot="slider-thumb"]'));
    if (!track) throw new Error('no slider');
    // How much of the photo has its color, every frame.
    await page.evaluate(() => {
      const seen: number[] = [];
      Object.assign(window, { __reach: seen });
      const small = new OffscreenCanvas(100, 1);
      const context = small.getContext('2d', { willReadFrequently: true });
      const look = () => {
        const marks = document.querySelector<HTMLCanvasElement>(
          '[data-clipping-marks="reach"]',
        );
        if (marks && context) {
          context.drawImage(marks, 0, 0, 100, 1);
          const { data } = context.getImageData(0, 0, 100, 1);
          let count = 0;
          for (let i = 0; i < data.length; i += 4) {
            if (Math.abs(data[i] - data[i + 2]) > 6) count++;
          }
          if (count !== seen.at(-1)) seen.push(count);
        }
        requestAnimationFrame(look);
      };
      look();
    });
    await page.mouse.move(thumb.x, thumb.y);
    await page.mouse.down();
    const to = async (share: number, steps: number) => {
      const from = await middleOf(slider.locator('[data-slot="slider-thumb"]'));
      const end = track.x + track.width * share;
      for (let i = 1; i <= steps; i++) {
        await page.mouse.move(from.x + ((end - from.x) * i) / steps, thumb.y);
        await page.evaluate(
          () => new Promise((next) => requestAnimationFrame(next)),
        );
      }
    };
    await to(0.02, 60);
    await to(0.98, 90);
    // Read before it is let go: it grew and shrank with the hand.
    const seen = await page.evaluate(
      () => (window as unknown as { __reach: number[] }).__reach,
    );
    await expect(reachOf(page)).toBeVisible();
    await page.mouse.up();
    const least = Math.min(...seen);
    const lowest = seen.indexOf(least);
    expect(new Set(seen).size).toBeGreaterThan(6);
    expect(Math.max(...seen.slice(lowest))).toBeGreaterThan(least + 20);
  });
});

test.describe('colors picked on the photo', () => {
  test('are what an agent reads there, one after another, the dropper gone each time', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await open(page, {
      name: 'grain.png',
      mimeType: 'image/png',
      buffer: pixelPng(300, 200, (x, y) => [
        (x * 7 + y * 3) % 256,
        (x * 3 + y * 11) % 256,
        (x * 5 + y * 5) % 256,
      ]),
    });
    await addLayer(page, 'layer:adjust', { contrast: 12, saturation: 20 });
    await addLayer(page, 'layer:curve', { lights: 20 });
    await lookAtPhoto(page);
    const places: [number, number][] = [
      [0.21, 0.33],
      [0.63, 0.52],
      [0.87, 0.81],
    ];
    const read: string[] = [];
    for (const [index, place] of places.entries()) {
      const under = (await allSteps(page)).filter(
        ({ toolId }) => toolId !== 'layer:curve',
      );
      const { samples } = (await call(page, 'sample', {
        photoId: null,
        points: [{ x: place[0], y: place[1] }],
        size: 5,
        region: null,
        upTo: under.at(-1)?.stepId ?? 'source',
      })) as { samples: { hex: string }[] };
      read.push(samples[0].hex);
      await pickPoint(page, place);
      await expect(pointDropper(page)).toHaveCount(0);
      await expect
        .poll(async () => (await pointsOf(page)).length)
        .toBe(index + 1);
      // Pressed again, the photo is only pressed.
      const at = await onPhoto(page, ...place);
      await page.mouse.click(at.x, at.y);
      await settle(page);
      expect(await pointsOf(page)).toHaveLength(index + 1);
      // Moves what the next is read from, so each is of its own place.
      await fill(page, 'Hue shift', 10 * (index + 1));
    }
    expect((await pointsOf(page)).map(({ values }) => values?.color)).toEqual(
      read,
    );
    expect(await toolsOf(page)).toEqual([
      'adjust',
      'point-color',
      'point-color',
      'point-color',
      'curve',
    ]);
    const picked = panelOf(page).getByRole('group', { name: 'Picked colors' });
    await expect(picked.getByRole('button')).toHaveCount(3);
    await expect(
      picked.getByRole('button', { name: 'Picked color 3' }),
    ).toHaveAttribute('aria-pressed', 'true');
  });

  test('one picked again keeps its values; its eye, its bin, its group and all of it are one undo each', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await open(page, fields());
    await pickPoint(page, FIELDS.skin.at);
    await fill(page, 'Hue shift', 15);
    await fill(page, 'Saturation shift', -20);
    await fill(page, 'Lightness shift', 25);
    await fill(page, 'Range', 30);
    await pickPoint(page, FIELDS.green.at);
    await fill(page, 'Hue shift', 90);
    const [skin, green] = await pointsOf(page);
    expect(skin.values).toEqual({
      color: '#e0ac8c',
      hue: 15,
      saturation: -20,
      lightness: 25,
      range: 30,
    });
    const steps = (count: number) =>
      expect.poll(async () => (await pointsOf(page)).length).toBe(count);

    const picked = panelOf(page).getByRole('group', { name: 'Picked colors' });
    await picked.getByRole('button', { name: 'Picked color 1' }).click();
    const again = pointOf(page).getByRole('button', {
      name: 'Pick this color again on the photo',
    });
    await again.click();
    await expect(again).toHaveAttribute('aria-pressed', 'true');
    const before = await documentOf(page);
    const at = await onPhoto(page, ...FIELDS.pink.at);
    await page.mouse.click(at.x, at.y);
    await expect(pointDropper(page)).toHaveCount(0);
    await expect
      .poll(async () => (await pointsOf(page))[0].values)
      .toEqual({ ...skin.values, color: '#c82878' });
    await steps(2);
    await undoOnce(page);
    await expect.poll(() => documentOf(page)).toBe(before);

    // Off by its eye: its change alone is gone, nothing says it is hidden.
    await picked.getByRole('button', { name: 'Picked color 2' }).click();
    const changed = await colorsAt(page, [FIELDS.skin.at, FIELDS.green.at]);
    expect(changed[1]).not.toEqual(FIELDS.green.color);
    await pointOf(page)
      .getByRole('button', { name: 'Hide this color' })
      .click();
    const [same, back] = await colorsAt(page, [
      FIELDS.skin.at,
      FIELDS.green.at,
    ]);
    // The engine's table moves every color by up to a level.
    expect(near(same, changed[0], 1)).toBe(true);
    expect(near(back, FIELDS.green.color, 1)).toBe(true);
    await expect(ui(page).column.locator('[data-held]')).toHaveCount(0);
    await picked.getByRole('button', { name: 'Picked color 1' }).click();
    await fill(page, 'Lightness shift', -30);
    await expect
      .poll(async () => (await pointsOf(page))[0].values?.lightness)
      .toBe(-30);
    await undoOnce(page);
    await undoOnce(page);
    await expect.poll(() => documentOf(page)).toBe(before);

    await picked.getByRole('button', { name: 'Picked color 2' }).click();
    await pointOf(page)
      .getByRole('button', { name: 'Remove this color' })
      .click();
    await steps(1);
    expect((await pointsOf(page))[0].stepId).toBe(skin.stepId);
    await undoOnce(page);
    await steps(2);
    expect((await pointsOf(page))[1].stepId).toBe(green.stepId);

    // The group put back takes them all; so does all of it, gray with them.
    await panelOf(page)
      .getByRole('button', { name: 'Reset point color settings' })
      .click();
    await steps(0);
    await undoOnce(page);
    await expect.poll(() => documentOf(page)).toBe(before);
    await grayButton(page).click();
    const gray = await documentOf(page);
    await panelOf(page).getByRole('button', { name: 'Reset values' }).click();
    await expect.poll(() => toolsOf(page)).toEqual([]);
    expect(await colorsAt(page, [FIELDS.pink.at])).toEqual([FIELDS.pink.color]);
    await undoOnce(page);
    await expect.poll(() => documentOf(page)).toBe(gray);
  });

  test('where nothing of the photo is, nothing is picked and the dropper stays', async ({
    page,
  }) => {
    await open(
      page,
      await pictureFile(
        page,
        'hole.png',
        'image/png',
        { width: 200, height: 100 },
        (x, y) => (x < 100 ? [200, 90, y < 90 ? 40 : 50] : [0, 0, 0, 0]),
      ),
    );
    await pickPoint(page, [0.75, 0.5]);
    await expect(page.getByText('Nothing of the photo is there')).toBeVisible();
    await expect(pointDropper(page)).toBeVisible();
    expect(await toolsOf(page)).toEqual([]);
    const at = await onPhoto(page, 0.25, 0.5);
    await page.mouse.click(at.x, at.y);
    await expect(pointDropper(page)).toHaveCount(0);
    await expect
      .poll(async () => (await pointsOf(page))[0]?.values)
      .toEqual({ color: '#c85a28' });
  });
});

const showRange = (page: Page, name: string) =>
  gradingOf(page).getByRole('button', { name, exact: true }).click();

test.describe('grading', () => {
  const RANGES = ['Shadows', 'Midtones', 'Highlights', 'Global'];
  const gradeOf = async (page: Page, range: string) => {
    const values = await valuesOf(page, 'layer:color-grading');
    const key = range.toLowerCase();
    return [
      Number(values?.[`${key}Hue`] ?? 0),
      Number(values?.[`${key}Saturation`] ?? 0),
    ];
  };
  const close = ([hue, strength]: number[], to: number[]) => {
    expect(between(hue, to[0])).toBeLessThanOrEqual(1);
    expect(Math.abs(strength - to[1])).toBeLessThanOrEqual(1);
  };
  /** Where the handle stands: its hue and strength by its place alone. */
  const handleAt = async (page: Page) => {
    const wheel = await wheelOf(page).boundingBox();
    const at = await middleOf(wheelOf(page).locator('[data-grade-handle]'));
    if (!wheel) throw new Error('no wheel');
    const x = (at.x - wheel.x) / wheel.width - 0.5;
    const y = 0.5 - (at.y - wheel.y) / wheel.height;
    return [
      ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360,
      (Math.hypot(x, y) / 0.41) * 100,
    ];
  };

  test('the wheel’s handle and the numbers are one value, for each of the four, all on one wheel', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    // Every run the window asks of its worker, and how long it waits for more.
    await page.addInitScript(() => {
      const runs: (number | undefined)[] = [];
      Object.assign(window, { __runs: runs });
      window.Worker = class extends Worker {
        postMessage(message: unknown, transfer?: unknown) {
          const { type, settle } = (message ?? {}) as {
            type?: string;
            settle?: number;
          };
          if (type === 'run') runs.push(settle);
          super.postMessage(message, transfer as []);
        }
      };
    });
    await page.goto('/');
    await open(page, fields());
    await openGroup(page, 'Color grading');
    let hue = 20;
    for (const range of RANGES) {
      await showRange(page, range);
      const from = await onWheel(page, hue + 60, 30);
      const to = await onWheel(page, hue, 70);
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      close(await gradeOf(page, range), [hue + 60, 30]);
      await page.evaluate(() => {
        (window as unknown as { __runs: unknown[] }).__runs.length = 0;
      });
      await page.mouse.move(to.x, to.y, { steps: 8 });
      await expect(numberOf(page, `${range} saturation`)).toHaveValue(
        /^(69|70|71)$/,
      );
      // Under the hand, only previews are asked for.
      const runs = await page.evaluate(
        () => (window as unknown as { __runs: number[] }).__runs,
      );
      expect(runs.every((settle) => settle > 0)).toBe(true);
      await page.mouse.up();
      close(await gradeOf(page, range), [hue, 70]);
      // Typed, the handle goes there.
      await fill(page, `${range} hue`, hue + 5);
      await fill(page, `${range} saturation`, 45);
      await settle(page);
      close(await handleAt(page), [hue + 5, 45]);
      hue += 90;
    }
    await expect(wheelOf(page).locator('[data-grade-dot]')).toHaveCount(3);
    // One drag, one undo: Global's three changes, the wheel's as one.
    await undoOnce(page);
    await undoOnce(page);
    close(await gradeOf(page, 'Global'), [290, 70]);
    await undoOnce(page);
    expect(await gradeOf(page, 'Global')).toEqual([0, 0]);

    // Global has no part in how the ranges meet: still there, and still.
    const before = await gradingOf(page).boundingBox();
    const blending = gradingOf(page).getByRole('spinbutton', {
      name: 'Blending',
    });
    await expect(gradingOf(page).locator('[data-grading-whole]')).toBeVisible();
    expect(await blending.evaluate((input) => !!input.closest('[inert]'))).toBe(
      true,
    );
    // A dot pressed is the range shown; nothing of it moves.
    const kept = await documentOf(page);
    const dot = await middleOf(
      wheelOf(page).locator('[data-grade-dot="midtones"]'),
    );
    await page.mouse.click(dot.x, dot.y);
    await expect(
      gradingOf(page).getByRole('button', { name: 'Midtones', exact: true }),
    ).toHaveAttribute('aria-pressed', 'true');
    expect(await documentOf(page)).toBe(kept);
    expect(await gradingOf(page).boundingBox()).toEqual(before);
    await fill(page, 'Blending', 80);
    await becomes(page, 'layer:color-grading', 'blending').toBe(80);
  });

  test('the ring and ⌘ are the hue alone, ⇧ the strength, ⌥ slow; pressed twice it has none', async ({
    page,
  }) => {
    await open(page, fields());
    await openGroup(page, 'Color grading');
    await fill(page, 'Shadows hue', 90);
    await fill(page, 'Shadows saturation', 40);
    const drag = async (
      from: { x: number; y: number },
      to: { x: number; y: number },
      key?: string,
    ) => {
      await page.mouse.move(from.x, from.y);
      if (key) await page.keyboard.down(key);
      await page.mouse.down();
      await page.mouse.move(to.x, to.y, { steps: 6 });
      await page.mouse.up();
      if (key) await page.keyboard.up(key);
    };
    // Round the ring, from its handle's side to the other.
    await drag(await onWheel(page, 90, 114), await onWheel(page, 200, 114));
    close(await gradeOf(page, 'Shadows'), [200, 40]);
    expect((await gradeOf(page, 'Shadows'))[1]).toBe(40);
    await drag(
      await onWheel(page, 200, 40),
      await onWheel(page, 150, 90),
      'Control',
    );
    close(await gradeOf(page, 'Shadows'), [150, 40]);
    expect((await gradeOf(page, 'Shadows'))[1]).toBe(40);
    const [hue] = await gradeOf(page, 'Shadows');
    await drag(
      await onWheel(page, hue, 40),
      await onWheel(page, hue + 20, 90),
      'Shift',
    );
    const [same, stronger] = await gradeOf(page, 'Shadows');
    expect(same).toBe(hue);
    expect(Math.abs(stronger - 90 * Math.cos(Math.PI / 9))).toBeLessThan(2);
    // A fifth of the way.
    await fill(page, 'Shadows hue', 0);
    await fill(page, 'Shadows saturation', 20);
    await settle(page);
    await drag(await onWheel(page, 0, 20), await onWheel(page, 0, 70), 'Alt');
    close(await gradeOf(page, 'Shadows'), [0, 30]);

    const strong = await documentOf(page);
    const on = await middleOf(wheelOf(page).locator('[data-grade-handle]'));
    await page.mouse.dblclick(on.x, on.y);
    await expect.poll(() => gradeOf(page, 'Shadows')).toEqual([0, 0]);
    await undoOnce(page);
    await expect.poll(() => documentOf(page)).toBe(strong);
    // Two presses elsewhere only take it there.
    const else_ = await onWheel(page, 240, 60);
    await page.mouse.dblclick(else_.x, else_.y);
    close(await gradeOf(page, 'Shadows'), [240, 60]);
    // The keys: round, and stronger.
    const handle = wheelOf(page).locator('[data-grade-handle]');
    await handle.focus();
    const [h, s] = await gradeOf(page, 'Shadows');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Shift+ArrowLeft');
    await page.keyboard.press('Shift+ArrowUp');
    await page.keyboard.press('ArrowDown');
    await expect.poll(() => gradeOf(page, 'Shadows')).toEqual([h - 9, s + 9]);
    await expect(handle).toHaveAttribute(
      'aria-valuetext',
      `Hue ${h - 9}°, saturation ${s + 9}`,
    );
    // Escape in the middle of a drag leaves nothing of it.
    const kept = await documentOf(page);
    const start = await middleOf(handle);
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(start.x + 30, start.y + 30, { steps: 3 });
    await page.keyboard.press('Escape');
    await page.mouse.up();
    await expect.poll(() => documentOf(page)).toBe(kept);
  });

  test('the wheel is whole in view, whatever the window and the column’s width', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    for (const [width, height, column] of [
      [1280, 800, 280],
      [1280, 800, 480],
      [1280, 620, 480],
      [820, 1180, null],
      [390, 844, null],
    ] as const) {
      await page.setViewportSize({ width, height });
      await page.evaluate((width) => {
        localStorage.setItem('toollyst:column', JSON.stringify({ width }));
      }, column);
      await page.goto('/');
      await open(page, fields());
      await openGroup(page, 'Color grading');
      await wheelOf(page).scrollIntoViewIfNeeded();
      await settle(page);
      await expect(wheelOf(page), `${width}×${height}`).toBeInViewport({
        ratio: 1,
      });
      const box = await wheelOf(page).boundingBox();
      // As tall as what is seen of the column under its histogram, at least.
      expect(box?.width, `${width}×${height}`).toBeGreaterThan(
        height < 700 ? 110 : 150,
      );
      expect(Math.abs((box?.width ?? 0) - (box?.height ?? 0))).toBeLessThan(1);
    }
  });

  test('the photo is tinted with the hue under the handle; what is drawn here is the same in both themes', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    /** Colors on a part's picture at places of it, 0–1. */
    const paint = async (
      part: ReturnType<Page['locator']>,
      places: [number, number][],
    ) => {
      await part.scrollIntoViewIfNeeded();
      const base64 = (await part.screenshot()).toString('base64');
      return (
        await decode(page, { base64, mimeType: 'image/png' }, places)
      ).pixels.map((color) => color.slice(0, 3));
    };
    const drawn: Record<string, unknown> = {};
    for (const theme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: theme });
      await page.goto('/');
      await open(page, solidPhoto('gray.png', 60, 40, [128, 128, 128]));
      const parts: number[][][] = [];
      await openGroup(page, 'Color mixer');
      for (const band of ['red', 'aqua', 'magenta']) {
        parts.push(
          await paint(mixerOf(page).locator(`[data-band="${band}"] button`), [
            [0.5, 0.5],
          ]),
        );
      }
      for (const name of ['Green hue', 'Green saturation', 'Green luminance']) {
        if (name === 'Green hue') await showBand(page, 'Green');
        parts.push(
          await paint(
            mixerOf(page)
              .getByRole('group', { name, exact: true })
              .locator('[data-slot="slider-track"]'),
            [
              [0.1, 0.5],
              [0.9, 0.5],
            ],
          ),
        );
      }
      await openGroup(page, 'Color grading');
      /** The wheel's color at a hue, without its handle over it. */
      const places = [30, 90, 150, 210, 270, 330].map(
        (hue): [number, number] => [
          0.5 + 0.41 * 0.5 * Math.cos((hue * Math.PI) / 180),
          0.5 - 0.41 * 0.5 * Math.sin((hue * Math.PI) / 180),
        ],
      );
      const wheel = await paint(wheelOf(page), places);
      parts.push(wheel);
      drawn[theme] = parts;
      if (theme === 'dark') continue;
      await showRange(page, 'Global');
      for (const [i, hue] of [30, 90, 150, 210, 270, 330].entries()) {
        const at = await onWheel(page, hue, 50);
        await page.mouse.click(at.x, at.y);
        await expect
          .poll(() => gradeOf(page, 'Global').then(([h]) => between(h, hue)))
          .toBeLessThanOrEqual(1);
        const [tinted] = await colorsAt(page, [[0.5, 0.5]]);
        expect(
          between(hueOf(tinted), hueOf(wheel[i])),
          `${hue}°: ${tinted} under ${wheel[i]}`,
        ).toBeLessThanOrEqual(3);
      }
    }
    expect(drawn.dark).toEqual(drawn.light);
  });
});

test('a layer of any of the four laid over the photo is set by the same controls, no value twice', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await open(page, fields());
  await openValues(page);
  const { column } = ui(page);
  /** Each kind's controls, how many numbers they are, and what shows them part by part. */
  const own = {
    'layer:mixer': [
      mixerOf(page),
      24,
      mixerOf(page).locator('[data-band] button'),
    ],
    'layer:point-color': [pointOf(page), 4, null],
    'layer:color-grading': [
      gradingOf(page),
      14,
      gradingOf(page).getByRole('group').first().getByRole('button'),
    ],
    'layer:black-white': [grayOf(page), 8, null],
  } as const;
  /** What each number is called, to who hears it. */
  const labels = async (within: Locator) =>
    [...(await within.ariaSnapshot()).matchAll(/- spinbutton "([^"]+)"/g)].map(
      ([, name]) => name,
    );
  for (const [toolId, [part, numbers, shows]] of Object.entries(own)) {
    const added = await put(page, toolId, {
      mask: 'linear',
      ...(toolId === 'layer:black-white' ? { tint: true } : {}),
    });
    await expect(part, toolId).toBeVisible();
    const folded = column.locator(
      '[data-step] h3 button[aria-expanded="false"]',
    );
    while (await folded.count()) await folded.first().click();
    // Every value of it is there, and once: not in the form under it too.
    const seen = new Set<string>();
    for (const show of shows ? await shows.all() : [null]) {
      await show?.click();
      const all = await labels(column);
      for (const name of await labels(part)) {
        seen.add(name);
        expect(
          all.filter((each) => each === name),
          `${toolId}: ${name}`,
        ).toHaveLength(1);
      }
    }
    expect([...seen], toolId).toHaveLength(numbers);
    await call(page, 'remove', { photoId: null, id: added.stepId });
  }
  // Each changes its own layer.
  await put(page, 'layer:mixer', { mask: 'linear' });
  await showBand(page, 'Orange');
  await column.getByRole('spinbutton', { name: 'Orange hue' }).fill('12');
  await expect
    .poll(() => valuesOf(page, 'layer:mixer'))
    .toEqual({ mask: 'linear', orangeHue: 12 });
  await put(page, 'layer:color-grading', { mask: 'linear' });
  await showRange(page, 'Shadows');
  const at = await onWheel(page, 120, 60);
  await page.mouse.click(at.x, at.y);
  await expect
    .poll(async () =>
      Number(
        (await valuesOf(page, 'layer:color-grading'))?.shadowsSaturation ?? 0,
      ),
    )
    .toBeGreaterThan(57);
  await put(page, 'layer:point-color', { mask: 'linear' });
  await pointOf(page)
    .getByRole('button', { name: 'Pick this color again on the photo' })
    .click();
  const green = await onPhoto(page, ...FIELDS.green.at);
  await page.mouse.click(green.x, green.y);
  await expect
    .poll(async () => (await valuesOf(page, 'layer:point-color'))?.color)
    .toBe('#3cb43c');
  await put(page, 'layer:black-white', { mask: 'linear' });
  await takePull(page);
  await dragUp(page, FIELDS.blue.at, 15);
  // Its blue, a little of it tinted by the layers under it.
  await expect
    .poll(async () => (await valuesOf(page, 'layer:black-white'))?.blues)
    .toBeGreaterThan(32);
});

test.describe('on a disk', () => {
  // A private window's room follows the machine's memory: on a small one it
  // is less than the system keeps free, and no project file opens.
  test.use({ diskProfile: true });

  test('what an agent adds in another order is the file the panel makes, and the same opened again', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await open(page, fields());
    await openGroup(page, 'Color grading');
    await fill(page, 'Shadows hue', 200);
    await fill(page, 'Shadows saturation', 60);
    await openGroup(page, 'Color mixer');
    await fill(page, 'Red luminance', -40);
    await grayButton(page).click();
    await fill(page, 'Blues', 90);
    await fill(page, 'Exposure', 8);
    const order = ['adjust', 'black-white', 'mixer', 'color-grading'];
    await expect.poll(() => toolsOf(page)).toEqual(order);
    const mine = (await exported(page)).base64;
    const project = await exported(page, { format: 'project' });
    await call(page, 'close_photo', { photoId: null });
    await pasteFile(page, {
      name: 'fields.toollyst',
      mimeType: '',
      buffer: project.bytes,
    });
    expect((await exported(page)).base64).toBe(mine);
    expect(await toolsOf(page)).toEqual(order);

    await openValues(page);
    await lookAtPhoto(page);
    await panelOf(page).getByRole('button', { name: 'Reset values' }).click();
    await expect.poll(() => toolsOf(page)).toEqual([]);
    await addLayer(page, 'layer:color-grading', {
      shadowsHue: 200,
      shadowsSaturation: 60,
    });
    await addLayer(page, 'layer:mixer', { redLuminance: -40 });
    await addLayer(page, 'layer:black-white', { blues: 90 });
    await addLayer(page, 'layer:adjust', { exposure: 8 });
    expect(await toolsOf(page)).toEqual(order);
    expect((await exported(page)).base64).toBe(mine);
    // And it is what the panel shows.
    await lookAtPhoto(page);
    await expect(numberOf(page, 'Blues')).toHaveValue('90');
    await expect(numberOf(page, 'Shadows hue')).toHaveValue('200');
  });
});

for (const language of ['English', 'Korean'] as const) {
  const korean = language === 'Korean';
  for (const theme of ['light', 'dark'] as const) {
    test(`every new control fits every window, and nothing moves with a color: ${language}, ${theme}`, async ({
      page,
    }) => {
      test.setTimeout(120_000);
      await page.emulateMedia({ colorScheme: theme });
      await page.goto(korean ? '/ko' : '/');
      await open(page, fields());
      for (const color of ['#c82878', '#3cb43c', '#e0ac8c']) {
        await addLayer(page, 'layer:point-color', { color, hue: 5 });
      }
      await addLayer(page, 'layer:mixer', { blueSaturation: -100 });
      await addLayer(page, 'layer:color-grading', {
        shadowsHue: 200,
        shadowsSaturation: 60,
        highlightsHue: 40,
        highlightsSaturation: 50,
      });
      await lookAtPhoto(page);
      for (const [width, height] of [
        [1024, 768],
        [1280, 800],
        [820, 1180],
        [390, 844],
      ] as const) {
        await page.setViewportSize({ width, height });
        await settle(page);
        const column = await openValues(page);
        for (const gray of [false, true]) {
          if (gray) {
            await panelOf(page)
              .getByRole('button', { name: /^(Black & white|흑백)$/ })
              .click();
          } else await openEvery(page, korean);
          const where = `${language}, ${theme}, ${width}×${height}${gray ? ', gray' : ''}`;
          const bar = column.locator('[data-bar]');
          expect(await misplaced(bar), where).toEqual([]);
          expect(await cutValues(bar), where).toEqual([]);
          expect(await wrappedLabels(page), where).toEqual([]);
          await expectNoCutText(page, where);
          await expectNoHorizontalOverflow(page);
          if (!gray) {
            // Another color, another range: what is under it stays.
            const gap = async (from: Locator, name: RegExp) => {
              const next = panelOf(page).getByRole('region', { name });
              const [top, under] = [
                await from.boundingBox(),
                await next.boundingBox(),
              ];
              return (under?.y ?? 0) - (top?.y ?? 0);
            };
            const mixer = () =>
              gap(mixerOf(page), /^(Point color|포인트 색상)$/);
            const grading = () =>
              gap(gradingOf(page), /^(Calibration|카메라 보정)$/);
            const green = mixerOf(page).locator('[data-band="green"] button');
            await green.click();
            await settle(page);
            const under = await mixer();
            await mixerOf(page).locator('[data-band="blue"] button').click();
            await settle(page);
            expect(await mixer(), where).toBe(under);
            const ranges = gradingOf(page)
              .getByRole('group')
              .first()
              .getByRole('button');
            await ranges.first().click();
            await settle(page);
            const below = await grading();
            await ranges.last().click();
            await settle(page);
            expect(await grading(), where).toBe(below);
            await expectNoCutText(page, where);
          }
        }
        await panelOf(page)
          .getByRole('button', { name: /^(Black & white|흑백)$/ })
          .click();
      }
    });
  }
}

test('works with the keyboard alone, everything named', async ({ page }) => {
  test.setTimeout(90_000);
  await open(page, fields());
  await openGroup(page, 'Color mixer');
  await openGroup(page, 'Point color');
  await openGroup(page, 'Color grading');
  await expectAllNamed(page, 'every group of color');
  const blue = mixerOf(page).getByRole('button', { name: 'Blue' });
  await tabTo(page, blue);
  await page.keyboard.press('Enter');
  await expect(blue).toHaveAttribute('aria-pressed', 'true');
  const reach = reachButton(page).first();
  await tabTo(page, reach);
  await page.keyboard.press('Space');
  await expect(reachOf(page)).toBeVisible();
  await page.keyboard.press('Space');
  await expect(reachOf(page)).toHaveCount(0);

  // A color from the middle of the photo, by its button, the arrows and Enter.
  const pick = panelOf(page).getByRole('button', {
    name: 'Pick a color on the photo',
  });
  await tabTo(page, pick);
  await page.keyboard.press('Enter');
  await expect(pointDropper(page)).toBeFocused();
  await page.keyboard.press('ArrowRight');
  for (let i = 0; i < 12; i++) await page.keyboard.press('Shift+ArrowDown');
  await page.keyboard.press('Enter');
  await expect(pointDropper(page)).toHaveCount(0);
  await expect
    .poll(async () => (await pointsOf(page))[0]?.values)
    .toEqual({ color: '#e0ac8c' });
  await expectAllNamed(page, 'a color picked');

  const handle = wheelOf(page).locator('[data-grade-handle]');
  await tabTo(page, handle);
  await page.keyboard.press('Shift+ArrowUp');
  await becomes(page, 'layer:color-grading', 'shadowsSaturation').toBe(10);
  await expect(handle).toHaveAttribute('aria-label', 'Shadows color');
  await expect(handle).toHaveAttribute(
    'aria-valuetext',
    'Hue 0°, saturation 10',
  );
});
