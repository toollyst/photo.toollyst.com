import type { Page } from '@playwright/test';
import {
  addLayer,
  call,
  exported,
  newCanvas,
  openImage,
  pasteFile,
  photos,
  setValues,
  standInLibRaw,
} from '../engine/agent';
import {
  H,
  light,
  RAW,
  roomPhoto,
  stepsOf,
  values16,
  valuesOf,
  W,
} from '../engine/develop';
import {
  expect,
  photo,
  pixelPng,
  settle,
  solidPhoto,
  stubCutoutModel,
  test,
  ui,
} from '../fixtures';
import { openValues, put } from '../screens/column';
import {
  becomes,
  dragSlider,
  numberOf,
  open,
  press,
  sliderOf,
  undoOnce,
} from './develop';
import {
  cornerOf,
  counts,
  histogramOf,
  lastLevels,
  marksOf,
  numbersOf,
  pictureFile,
  rests,
  sampled,
  shapeOf,
  shownAt,
  watchCounts,
  zonesOf,
} from './histogram';

/*
 * The histogram over the photo's values and what is lost on the photo
 * (docs/build/items/S-11.md, "히스토그램과 잘린 곳"). Levels and curves are
 * levels-curves.spec.ts; the tablet's and the phone's have files of their own.
 */

test.beforeEach(async ({ page }) => {
  await watchCounts(page);
  await page.goto('/');
});

/** The photo selected: the column is about its values. */
const lookAtPhoto = (page: Page) =>
  call(page, 'select', { photoId: null, id: 'source', same: null });

/** A ramp of grays with a black part and a white one: what is lost is known. */
const LOST_LEFT = 0.2;
const LOST_RIGHT = 0.7;
const ramp = (name = 'ramp.png', width = 400, height = 240) => ({
  name,
  mimeType: 'image/png',
  buffer: pixelPng(width, height, (x) => {
    const at = x / width;
    const gray =
      at < LOST_LEFT ? 0 : at >= LOST_RIGHT ? 255 : 40 + Math.round(at * 200);
    return [gray, gray, gray];
  }),
});

test.describe('the histogram', () => {
  test('is on top of the photo’s values, 80 px, and stays there as they scroll', async ({
    page,
  }) => {
    await open(page, roomPhoto());
    const values = ui(page).selectionBar;
    const histogram = histogramOf(page);
    await expect(histogram).toBeVisible();
    const before = await histogram.boundingBox();
    expect(before?.height).toBe(80);
    const auto = await page
      .getByRole('button', { name: 'Auto', exact: true })
      .first()
      .boundingBox();
    expect((before?.y ?? 0) + 80).toBeLessThanOrEqual(auto?.y ?? 0);
    await values.evaluate((element) => {
      element.scrollTop = element.scrollHeight;
    });
    await settle(page);
    await expect(histogram).toBeInViewport({ ratio: 1 });
    const after = await histogram.boundingBox();
    expect(Math.abs((after?.y ?? 0) - (before?.y ?? 0))).toBeLessThanOrEqual(5);
    // Nothing of what scrolls shows round it.
    const over = await page.evaluate(
      ({ x, y }) => {
        const at = document.elementFromPoint(x, y);
        return !!at?.closest('[aria-label="Light and color"]');
      },
      { x: (after?.x ?? 0) + 100, y: (after?.y ?? 0) - 2 },
    );
    expect(over).toBe(false);
  });

  test('asks for nothing while it isn’t seen', async ({ page }) => {
    await open(page, roomPhoto());
    const own = await addLayer(page, 'layer:adjust', { exposure: 5 });
    await lookAtPhoto(page);
    await lastLevels(page);
    const edits = async () => {
      const { asked } = await counts(page);
      for (const exposure of [10, 20, 30]) {
        await setValues(page, own.stepId as string, { exposure });
        await rests(page);
      }
      return (await counts(page)).asked - asked;
    };
    expect(await edits()).toBeGreaterThan(0);
    // A text selected: the column is about it.
    await put(page, 'layer:text', { text: 'Hi' });
    await expect(histogramOf(page)).toHaveCount(0);
    expect(await edits()).toBe(0);
    // The column folded.
    await lookAtPhoto(page);
    await expect(histogramOf(page)).toBeVisible();
    await press(page, 'ControlOrMeta+.');
    await expect(ui(page).column).toHaveCount(0);
    expect(await edits()).toBe(0);
  });

  test('says the numbers an agent reads right after an edit', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    /** The numbers under the photo's values are an agent's, up to `own`: the last of the photo's own steps. */
    const same = async (what: string, own = 'source') => {
      // Right after the edit: not the picture before it, nor a preview.
      const agent = await sampled(page, own);
      await lookAtPhoto(page);
      expect(numbersOf(await lastLevels(page)), what).toEqual(agent);
      await call(page, 'close_photo', { photoId: null });
    };
    const add = async (toolId: string, values: Record<string, unknown>) =>
      (await addLayer(page, toolId, values)).stepId as string;

    await openImage(page, roomPhoto());
    await add('layer:transform', { rotate: 90 });
    await add('layer:crop', {
      aspect: 'free',
      area: { x: 0.1, y: 0.2, width: 0.7, height: 0.6 },
    });
    await same(
      'turned, cropped and exposed',
      await add('layer:adjust', { exposure: 25, contrast: 20 }),
    );

    // White laid on it alone: the photo under it is what is counted.
    await openImage(page, roomPhoto());
    await add('layer:shape', {
      shape: 'rect',
      fill: '#ffffff',
      placement: { x: 0, y: 0, width: 0.5, height: 1, rotation: 0 },
    });
    await same('white over a photo with no settings');

    const clear = await pictureFile(
      page,
      'clear.png',
      'image/png',
      { width: 900, height: 600 },
      (x, y) => [x % 256, y % 256, (x + y) % 256, x < 300 ? 60 : 200],
    );
    await openImage(page, clear);
    await same('see-through', await add('layer:adjust', { exposure: 15 }));

    await openImage(page, solidPhoto('one.png', 500, 400, [200, 100, 50]));
    await same('one color', await add('layer:adjust', { exposure: 10 }));

    await openImage(page, {
      name: 'dot.png',
      mimeType: 'image/png',
      buffer: pixelPng(1, 1, () => [10, 200, 255]),
    });
    await same('one pixel');

    // A JPEG larger than its preview, its light pushed.
    const jpeg = await pictureFile(
      page,
      'large.jpg',
      'image/jpeg',
      { width: 3000, height: 2000 },
      (x, y) => {
        const n = Math.imul(x ^ (y << 11), 0x9e3779b1) >>> 24;
        return [
          60 + (x >> 4) + (n >> 3),
          90 + (y >> 5) + (n >> 2),
          150 + n / 4,
        ];
      },
    );
    await openImage(page, jpeg);
    await same(
      'a large JPEG',
      await add('layer:adjust', { exposure: 40, contrast: 30 }),
    );
  });

  test.describe('on a disk', () => {
    // A private window's room follows the machine's memory: on a small one it
    // is less than the system keeps free, and no project file opens.
    test.use({ diskProfile: true });

    test('on a canvas with a photo laid on it, says the finished picture’s, saved and opened again too', async ({
      page,
    }) => {
      test.setTimeout(60_000);
      const room = await openImage(page, roomPhoto());
      await newCanvas(page, 400, 300, '#ffffff');
      // Nothing on the paper yet: nothing to show, and nothing is lost.
      await openValues(page);
      await rests(page);
      expect(await shapeOf(histogramOf(page))).toBe('');
      await expect(cornerOf(page, 'highlights')).toHaveAttribute(
        'aria-disabled',
        'true',
      );
      await addLayer(page, 'layer:image', {
        photos: [room],
        placement: { x: 0.1, y: 0.1, width: 0.6, height: 0.6, rotation: 0 },
      });
      await lookAtPhoto(page);
      await rests(page);
      const agent = await sampled(page);
      expect(numbersOf(await lastLevels(page))).toEqual(agent);
      // The values here would only move the paper.
      await expect(zonesOf(page)).toHaveCount(0);

      const file = await exported(page, { format: 'project' });
      const project = {
        name: 'poster.toollyst',
        mimeType: '',
        buffer: Buffer.from(file.base64, 'base64'),
      };
      await call(page, 'close_photo', { photoId: null });
      await pasteFile(page, project);
      await expect
        .poll(async () => (await photos(page)).length)
        .toBeGreaterThan(0);
      await lookAtPhoto(page);
      await expect.poll(() => shapeOf(histogramOf(page))).not.toBe('');
      expect(numbersOf(await lastLevels(page))).toEqual(await sampled(page));
      await expect(zonesOf(page)).toHaveCount(0);
    });
  });
});

test.describe('while a value is dragged', () => {
  test('follows it, one count at a time, and ends on the last picture', async ({
    page,
  }) => {
    await open(page, photo('wide.png', 3000, 2000));
    await openValues(page);
    await rests(page);
    const histogram = histogramOf(page);
    const seen = new Set([await shapeOf(histogram)]);
    const from = (await counts(page)).got.length;
    const slider = await sliderOf(page, 'Exposure').boundingBox();
    if (!slider) throw new Error('not laid out');
    const y = slider.y + slider.height / 2;
    await page.mouse.move(slider.x + slider.width / 2, y);
    await page.mouse.down();
    for (let i = 1; i <= 24; i++) {
      await page.mouse.move(slider.x + slider.width * (0.5 + i / 60), y);
      await page.waitForTimeout(40);
      seen.add(await shapeOf(histogram));
    }
    // Before it is let go.
    expect(seen.size).toBeGreaterThan(3);
    const during = (await counts(page)).got.slice(from);
    expect(during.every(({ side }) => side === 512)).toBe(true);
    await page.mouse.up();
    const last = await lastLevels(page);
    expect(last).toMatchObject({ preview: false, side: 1024 });
    const { most, got } = await counts(page);
    expect(most).toBe(1);
    // A picture left behind never comes back.
    const chains = got.slice(from).map(({ chain }) => chain);
    const order = chains.filter((chain, i) => chain !== chains[i - 1]);
    expect(new Set(order).size).toBe(order.length);
    const own = (await stepsOf(page)).at(-1) as unknown as { stepId: string };
    expect(numbersOf(last)).toEqual(await sampled(page, own.stepId));
  });

  test('held still, it is counted whole before it is let go', async ({
    page,
  }) => {
    await open(page, roomPhoto());
    await openValues(page);
    await rests(page);
    await dragSlider(page, 'Exposure', 0.8, { up: false });
    const last = await lastLevels(page);
    expect(last).toMatchObject({ preview: false, side: 1024 });
    await page.mouse.up();
  });

  test('under a cutout it waits for the model, as the photo does', async ({
    page,
  }) => {
    await stubCutoutModel(page);
    await open(page, roomPhoto());
    await openValues(page);
    await numberOf(page, 'Contrast').fill('5');
    await becomes(page, 'layer:adjust', 'contrast').toBe(5);
    await lookAtPhoto(page);
    await addLayer(page, 'layer:cutout');
    await lookAtPhoto(page);
    await exported(page);
    await rests(page);
    const before = await shapeOf(histogramOf(page));
    await dragSlider(page, 'Contrast', 0.95, { up: false });
    await page.waitForTimeout(200);
    expect(await shapeOf(histogramOf(page))).toBe(before);
    await page.mouse.up();
    await expect.poll(() => shapeOf(histogramOf(page))).not.toBe(before);
  });

  test('another photo shows an empty box until its own are here', async ({
    page,
  }) => {
    await open(page, ramp());
    await openValues(page);
    await cornerOf(page, 'highlights').click();
    await expect(marksOf(page)).toBeVisible();
    await rests(page);
    const first = await shapeOf(histogramOf(page));
    const ids = (await photos(page)).map(({ photoId }) => photoId);
    // Every frame from here: whose histogram and marks show.
    await page.evaluate(() => {
      const seen: string[] = [];
      (window as unknown as { __seen: string[] }).__seen = seen;
      const look = () => {
        const name = document.querySelector(
          '[data-photo-shown] p span',
        )?.textContent;
        const shape = [
          ...document.querySelectorAll('[data-photo-histogram] path[data-ink]'),
        ]
          .map((path) => path.getAttribute('d'))
          .join('|');
        const marks = document.querySelector('[data-clipping-marks]');
        seen.push(`${name}~${shape}~${!!marks}`);
        requestAnimationFrame(look);
      };
      look();
    });
    await openImage(page, roomPhoto());
    await rests(page);
    const second = await shapeOf(histogramOf(page));
    expect(second).not.toBe(first);
    const seen = await page.evaluate(
      () => (window as unknown as { __seen: string[] }).__seen,
    );
    const wrong = seen.filter(
      (each) => each.startsWith('room.png~') && each.includes(first),
    );
    expect(wrong).toEqual([]);
    // The marks stay on for this photo, whose own they are.
    await expect(cornerOf(page, 'highlights')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(ids).toHaveLength(1);
  });
});

test.describe('dragged by its parts', () => {
  /** Drags from one place across the histogram by a share of its width. */
  async function dragHistogram(
    page: Page,
    from: number,
    by: number,
    { up = true } = {},
  ) {
    const at = await histogramOf(page).boundingBox();
    if (!at) throw new Error('not laid out');
    const y = at.y + at.height * 0.7;
    await page.mouse.move(at.x + at.width * from, y);
    await page.mouse.down();
    await page.mouse.move(at.x + at.width * (from + by), y, { steps: 6 });
    if (up) await page.mouse.up();
  }

  const PARTS = [
    ['Blacks', 'layer:tone', 'blacks', 0.05],
    ['Shadows', 'layer:tone', 'shadows', 0.2],
    ['Exposure', 'layer:adjust', 'exposure', 0.5],
    ['Highlights', 'layer:tone', 'highlights', 0.8],
    ['Whites', 'layer:tone', 'whites', 0.95],
  ] as const;

  test('moves the light each part is of, its slider with it, one undo', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await open(page, roomPhoto());
    await openValues(page);
    await expect(zonesOf(page)).toBeAttached();
    for (const [name, toolId, key, at] of PARTS) {
      const place = await histogramOf(page).boundingBox();
      if (!place) throw new Error('not laid out');
      await page.mouse.move(place.x + place.width * at, place.y + 50);
      await expect(zonesOf(page)).toContainText(name);
      const before = JSON.stringify(await stepsOf(page));
      const by = at > 0.5 ? -0.2 : 0.2;
      await dragHistogram(page, at, by, { up: false });
      // The whole width is the whole slider, −100 to 100; it follows the hand.
      const now = Number(await numberOf(page, name).inputValue());
      expect(Math.abs(now - by * 200), name).toBeLessThanOrEqual(3);
      await page.mouse.up();
      expect((await valuesOf(page, toolId))?.[key]).toBe(now);
      await undoOnce(page);
      await expect
        .poll(async () => JSON.stringify(await stepsOf(page)))
        .toBe(before);
    }
  });

  test('put back by Escape, and nothing at all by passing over it', async ({
    page,
  }) => {
    await open(page, roomPhoto());
    await openValues(page);
    await expect(zonesOf(page)).toBeAttached();
    await dragHistogram(page, 0.5, 0.2, { up: false });
    await expect(numberOf(page, 'Exposure')).not.toHaveValue('0');
    await page.keyboard.press('Escape');
    await page.mouse.up();
    await expect(numberOf(page, 'Exposure')).toHaveValue('0');
    expect(await stepsOf(page)).toEqual([]);
    // Less than a drag: two pixels.
    const at = await histogramOf(page).boundingBox();
    if (!at) throw new Error('not laid out');
    await page.mouse.move(at.x + at.width / 2, at.y + 40);
    await page.mouse.down();
    await page.mouse.move(at.x + at.width / 2 + 2, at.y + 40);
    await page.mouse.up();
    expect(await stepsOf(page)).toEqual([]);
  });

  test('says why where the layer is hidden, and changes nothing', async ({
    page,
  }) => {
    await open(page, roomPhoto());
    const own = await addLayer(page, 'layer:adjust', { exposure: 10 });
    await call(page, 'set_hidden', {
      photoId: null,
      id: own.stepId,
      hidden: true,
    });
    await lookAtPhoto(page);
    await expect(zonesOf(page)).toBeAttached();
    const before = JSON.stringify(await stepsOf(page));
    await dragHistogram(page, 0.5, 0.2);
    expect(JSON.stringify(await stepsOf(page))).toBe(before);
    const note = page.locator('[data-held]');
    await expect(note).toBeInViewport({ ratio: 1 });
    // Clear of the histogram over it, however far the values are scrolled.
    await ui(page).selectionBar.evaluate((element) => {
      element.scrollTop = 300;
    });
    const [said, box] = [
      await note.boundingBox(),
      await histogramOf(page).boundingBox(),
    ];
    expect(said?.y).toBeGreaterThanOrEqual((box?.y ?? 0) + (box?.height ?? 0));
  });

  test('on a RAW, exposure waits for its camera data and says so', async ({
    page,
  }) => {
    let give = () => {};
    const held = new Promise<void>((resolve) => {
      give = resolve;
    });
    await standInLibRaw(page, W, H, values16(light), async (decode) => {
      if (decode > 1) await held;
      return undefined;
    });
    await open(page, RAW);
    await openValues(page);
    await expect(zonesOf(page)).toBeAttached();
    const before = JSON.stringify(await stepsOf(page));
    await dragHistogram(page, 0.5, 0.1);
    await expect(zonesOf(page)).toContainText('Reading the camera’s data');
    expect(JSON.stringify(await stepsOf(page))).toBe(before);
    give();
    await expect(sliderOf(page, 'Exposure')).toBeEnabled();
    await expect
      .poll(async () => {
        await dragHistogram(page, 0.5, 0.1);
        return (await valuesOf(page, 'layer:raw'))?.exposure;
      })
      .toBeGreaterThan(0);
  });
});

test.describe('what is lost', () => {
  const AT = {
    shadows: [0.1, 0.5],
    middle: [0.45, 0.5],
    highlights: [0.85, 0.5],
  } as const;
  const places = Object.values(AT);
  const isRed = ([r, g, b]: number[]) => r > 230 && g < 30 && b < 30;
  const isBlue = ([r, g, b]: number[]) => r < 30 && g < 30 && b > 230;

  test('is marked where it is, red and blue, and nowhere else', async ({
    page,
  }) => {
    await open(page, ramp());
    await openValues(page);
    await expect(cornerOf(page, 'shadows')).toHaveAttribute(
      'data-lost',
      'red green blue',
    );
    await expect(cornerOf(page, 'shadows')).toHaveAccessibleName(/20%/);
    await expect(cornerOf(page, 'highlights')).toHaveAccessibleName(/30%/);
    const [, plain] = await shownAt(page, places);
    await cornerOf(page, 'highlights').click();
    await cornerOf(page, 'shadows').click();
    await page.mouse.move(10, 400);
    await expect(marksOf(page)).toBeVisible();
    await rests(page);
    const [shadows, middle, highlights] = await shownAt(page, places);
    expect(isBlue(shadows), String(shadows)).toBe(true);
    expect(middle).toEqual(plain);
    expect(isRed(highlights), String(highlights)).toBe(true);
    // One end alone.
    await cornerOf(page, 'shadows').click();
    await page.mouse.move(10, 400);
    await expect
      .poll(async () => {
        const [dark, , light] = await shownAt(page, places);
        return [isBlue(dark), isRed(light)];
      })
      .toEqual([false, true]);
    // Brighter: more of it. The file knows nothing of the marks.
    await numberOf(page, 'Exposure').fill('60');
    await expect
      .poll(async () => isRed((await shownAt(page, [AT.middle]))[0]))
      .toBe(true);
    const { base64 } = await exported(page);
    expect(base64.length).toBeGreaterThan(0);
    const steps = (await stepsOf(page)).map(({ toolId }) => toolId);
    expect(steps).toEqual(['layer:adjust']);
  });

  test('follows the photo turned, cropped and close up', async ({ page }) => {
    await open(page, ramp());
    // The right part goes to the bottom; then the top tenth is cut off.
    await addLayer(page, 'layer:transform', { rotate: 90 });
    await addLayer(page, 'layer:crop', {
      aspect: 'free',
      area: { x: 0, y: 0.1, width: 1, height: 0.9 },
    });
    await lookAtPhoto(page);
    await cornerOf(page, 'highlights').click();
    await cornerOf(page, 'shadows').click();
    await expect(marksOf(page)).toBeVisible();
    await rests(page);
    const check = async () => {
      const [top, middle, bottom] = await shownAt(page, [
        [0.5, 0.05],
        [0.5, 0.45],
        [0.5, 0.85],
      ]);
      expect(isBlue(top), String(top)).toBe(true);
      expect(isRed(middle) || isBlue(middle), String(middle)).toBe(false);
      expect(isRed(bottom), String(bottom)).toBe(true);
    };
    await check();
    await press(page, 'ControlOrMeta+=');
    await settle(page);
    const stage = await ui(page).stage.boundingBox();
    expect(stage).not.toBeNull();
    const [middle] = await shownAt(page, [[0.5, 0.45]]);
    expect(isRed(middle) || isBlue(middle)).toBe(false);
  });

  test('steps aside for a text, a tool and a proposal, stays on while the column is folded, and is off when the app opens again', async ({
    page,
  }) => {
    await open(page, ramp());
    await openValues(page);
    await cornerOf(page, 'highlights').click();
    await expect(marksOf(page)).toBeVisible();
    const text = await put(page, 'layer:text', { text: 'Hi' });
    await expect(marksOf(page)).toHaveCount(0);
    await lookAtPhoto(page);
    await expect(marksOf(page)).toBeVisible();
    await press(page, 'c');
    await expect(marksOf(page)).toHaveCount(0);
    await press(page, 'Escape');
    await lookAtPhoto(page);
    await expect(marksOf(page)).toBeVisible();
    await press(page, 'ControlOrMeta+.');
    await expect(ui(page).column).toHaveCount(0);
    await expect(marksOf(page)).toBeVisible();
    await press(page, 'ControlOrMeta+.');
    await call(
      page,
      'set_values',
      {
        photoId: null,
        stepId: text.stepId,
        values: { text: 'Ho' },
        props: null,
      },
      'propose',
    );
    await expect(marksOf(page)).toHaveCount(0);
    // Another photo with nothing lost: still on, and it says so.
    await openImage(page, roomPhoto());
    await expect(cornerOf(page, 'highlights')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(cornerOf(page, 'highlights')).toHaveAttribute('data-lost', '');
    await page.goto('/');
    await open(page, ramp());
    await expect(cornerOf(page, 'highlights')).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });

  test('stands alone while ⌥ is held in a drag, before it or in the middle', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await open(page, ramp());
    await openValues(page);
    await rests(page);
    // Every frame: whether the photo under it still stands.
    await page.evaluate(() => {
      const bare: number[] = [];
      (window as unknown as { __bare: number[] }).__bare = bare;
      const look = () => {
        const drawn = document.querySelector('[data-stage] :is(canvas, img)');
        if (!drawn?.getBoundingClientRect().width) bare.push(performance.now());
        requestAnimationFrame(look);
      };
      look();
    });
    const LIGHT = [
      ['Exposure', 'highlights'],
      ['Highlights', 'highlights'],
      ['Whites', 'highlights'],
      ['Shadows', 'shadows'],
      ['Blacks', 'shadows'],
    ] as const;
    for (const [name, end] of LIGHT) {
      const slider = sliderOf(page, name);
      await slider.scrollIntoViewIfNeeded();
      const thumb = await slider
        .locator('[data-slot="slider-thumb"]')
        .boundingBox();
      if (!thumb) throw new Error('not laid out');
      const [x, y] = [thumb.x + thumb.width / 2, thumb.y + thumb.height / 2];
      const alone = page.locator(`[data-clipping-marks="${end}"]:visible`);
      await page.mouse.move(x, y);
      // Pressed first, let go of in the middle, pressed again there.
      await page.keyboard.down('Alt');
      await page.mouse.down();
      await page.mouse.move(x + 6, y, { steps: 3 });
      await expect(alone, name).toBeVisible();
      // Not lost: black at the bright end, white at the dark. What it is
      // busy with may be said over it for a moment.
      const plain = end === 'highlights' ? 0 : 255;
      await expect
        .poll(async () => (await shownAt(page, places))[1], { message: name })
        .toEqual([plain, plain, plain]);
      await page.keyboard.up('Alt');
      await expect(alone, name).toHaveCount(0);
      await page.mouse.move(x + 8, y);
      await expect(alone, name).toHaveCount(0);
      await page.keyboard.down('Alt');
      await expect(alone, name).toBeVisible();
      await page.mouse.up();
      await expect(alone, name).toHaveCount(0);
      await page.keyboard.up('Alt');
      await undoOnce(page);
    }
    const contrast = await sliderOf(page, 'Contrast').boundingBox();
    if (!contrast) throw new Error('not laid out');
    await page.keyboard.down('Alt');
    await page.mouse.move(contrast.x + contrast.width / 2, contrast.y + 4);
    await page.mouse.down();
    await page.mouse.move(contrast.x + contrast.width / 2 + 20, contrast.y + 4);
    await rests(page);
    await expect(marksOf(page)).toHaveCount(0);
    await page.mouse.up();
    await page.keyboard.up('Alt');
    expect(
      await page.evaluate(
        () => (window as unknown as { __bare: number[] }).__bare,
      ),
    ).toEqual([]);
  });
});
