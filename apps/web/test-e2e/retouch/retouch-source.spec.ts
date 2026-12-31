import type { Page } from '@playwright/test';
import { addLayer, call, exported, start } from '../engine/agent';
import { openFromDisk } from '../engine/files/on-disk';
import { idle, reopened, savedProject } from '../engine/models/kept';
import {
  expect,
  openWithPicker,
  pixelPng,
  settle,
  test,
  ui,
} from '../fixtures';
import { onScreen, type XY } from '../selection/area-draw';
import { apart, keepPicture, pixelsOf } from '../selection/area-work';
import {
  drawn,
  openPixels,
  press,
  type Rgb,
  retouched,
  retouchStage,
  setLine,
  stroke,
  strokesOver,
  takeRetouch,
} from './retouch';

/*
 * Where the stamp and the healing brush copy from, by hand
 * (docs/build/items/S-29.md): larger, turned and mirrored, from many
 * places, along a wall, and what is painted changed after.
 */

const SIZE: XY = [600, 400];

/** Bricks, each a little another color, so no two places are the same. */
const bricksAt = (x: number, y: number): Rgb => {
  const row = Math.floor(y / 30);
  const across = x + (row % 2) * 30;
  if (((y % 30) + 30) % 30 < 4 || ((across % 60) + 60) % 60 < 4) {
    return [220, 215, 205];
  }
  const brick = Math.floor(across / 60) * 7 + row * 13;
  return [120 + (brick % 9) * 10, 60 + (brick % 5) * 12, 50 + (brick % 7) * 8];
};
const openBricks = (page: Page) =>
  openPixels(page, SIZE, bricksAt, 'bricks.png');

const column = (page: Page) => ui(page).column;
const clones = async (page: Page) =>
  (await retouched(page)).filter(({ kind }) => kind === 'clone');
const undo = (page: Page) => page.keyboard.press('ControlOrMeta+z');

/** A part of the stage as it shows, without what lies over the photo. */
async function seenIn(page: Page, [x0, y0]: XY, [x1, y1]: XY) {
  const quiet = await page.addStyleTag({
    content:
      '[data-stroke-marks], [data-brush-ring], [data-source-cross] { visibility: hidden !important }',
  });
  const [left, top] = await onScreen(page, SIZE, [x0, y0]);
  const [right, bottom] = await onScreen(page, SIZE, [x1, y1]);
  const shot = await page.screenshot({
    clip: { x: left, y: top, width: right - left, height: bottom - top },
  });
  await quiet.evaluate((style) => (style as Element).remove());
  return shot.toString('base64');
}

/**
 * How many pixels of a picture are nowhere within a pixel of their place in
 * another, by `most` levels.
 */
const astray = (page: Page, a: string, b: string, most = 10) =>
  page.evaluate(
    async ([a, b, most]) => {
      const read = async (data: string) => {
        const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
        const bitmap = await createImageBitmap(new Blob([bytes]));
        const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
        const context = canvas.getContext('2d');
        if (!context) throw new Error('no canvas');
        context.drawImage(bitmap, 0, 0);
        return context.getImageData(0, 0, bitmap.width, bitmap.height);
      };
      const [one, two] = [await read(a), await read(b)];
      const { width, height } = one;
      let count = 0;
      for (let y = 1; y < height - 1; y++) {
        for (let x = 1; x < width - 1; x++) {
          const at = (y * width + x) * 4;
          let near = false;
          // Between the least and the most of those round it, a level or so past.
          near = [0, 1, 2].every((c) => {
            let [least, top] = [255, 0];
            for (let dy = -1; dy <= 1; dy++) {
              for (let dx = -1; dx <= 1; dx++) {
                const v = two.data[at + (dy * width + dx) * 4 + c];
                least = Math.min(least, v);
                top = Math.max(top, v);
              }
            }
            const v = one.data[at + c];
            return v >= least - most && v <= top + most;
          });
          if (!near) count++;
        }
      }
      return count;
    },
    [a, b, most] as const,
  );

/** The photo is drawn with what is painted so much later: until then what was laid is seen. */
const slowRuns = (page: Page, ms: number) =>
  page.evaluate((ms) => {
    const real = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (
      this: Worker,
      message: { type?: string },
      ...rest: never[]
    ) {
      if (message?.type === 'run') {
        setTimeout(() => real.call(this, message, ...rest), ms);
      } else real.call(this, message, ...rest);
    } as typeof real;
  }, ms);

for (const tool of ['clone', 'heal'] as const) {
  for (const [name, size, angle, flip] of [
    ['half as large', 50, 0, false],
    ['twice as large', 200, 0, false],
    ['turned by 30°', 100, 30, false],
    ['mirrored', 100, 0, true],
    ['all of it', 150, -40, true],
  ] as const) {
    test(`${tool}, ${name}: painted as it shows in the brush`, async ({
      page,
    }) => {
      await openBricks(page);
      await takeRetouch(page, tool);
      await setLine(page, 'Brush size', 70);
      await setLine(page, 'Softness', 0);
      await press(page, SIZE, [180, 130], { alt: true });
      await setLine(page, 'Source size', size);
      await setLine(page, 'Source angle', angle);
      if (flip) {
        await column(page).locator('[data-source-flip="across"]').click();
      }
      // What the brush shows before it paints.
      const box: [XY, XY] = [
        [340, 200],
        [500, 320],
      ];
      const inside: [XY, XY] = [
        [400 - 22, 260 - 22],
        [400 + 22, 260 + 22],
      ];
      await page.mouse.move(...(await onScreen(page, SIZE, [400, 260])));
      await expect(page.locator('[data-stroke-live="copy"]')).toHaveCount(1);
      const peeked = await seenIn(page, ...inside);
      await stroke(
        page,
        SIZE,
        [
          [400, 260],
          [440, 270],
        ],
        { hold: true },
      );
      const live = await seenIn(page, ...box);
      expect(
        await astray(page, peeked, await seenIn(page, ...inside)),
        'in the brush',
      ).toBe(0);
      await slowRuns(page, 1500);
      await page.mouse.up();
      await page.mouse.move(2, 2);
      await expect(page.locator('[data-stroke-live]')).toHaveCount(0);
      await expect(strokesOver(page)).toHaveCount(1);
      // Healed, its light is met as it is let go of.
      const laid = tool === 'heal' ? await seenIn(page, ...box) : live;
      await drawn(page);
      expect(await astray(page, laid, await seenIn(page, ...box))).toBe(0);
      const [painted] = await retouched(page);
      expect(painted.kind).toBe(tool);
      const { fromTransform, from } = painted.strokes[0];
      expect(from?.x).toBeCloseTo(180 / SIZE[0], 2);
      expect(Math.abs(fromTransform?.width ?? 0)).toBe(size);
      expect((fromTransform?.width ?? 0) < 0).toBe(flip);
      expect(fromTransform?.angle).toBe(flip ? -angle + 0 : angle);
    });
  }
}

test('six places are kept, each as large and turned as it was left, and gone back to', async ({
  page,
}) => {
  await openBricks(page);
  await takeRetouch(page, 'clone');
  await setLine(page, 'Brush size', 20);
  const places = [0, 1, 2, 3, 4, 5].map((i) => ({
    at: [60 + i * 40, 50 + (i % 3) * 40] as XY,
    size: 50 + i * 30,
    angle: i * 20 - 50,
  }));
  for (const { at, size, angle } of places) {
    await press(page, SIZE, at, { alt: true });
    await setLine(page, 'Source size', size);
    await setLine(page, 'Source angle', angle);
  }
  const listed = column(page).locator('[data-source]');
  await expect(listed).toHaveCount(6);
  const order = [3, 0, 5, 1, 4, 2];
  for (const [k, i] of order.entries()) {
    await column(page)
      .locator(`[data-source="${i + 1}"]`)
      .click();
    await expect(
      column(page).locator('[data-value]').filter({ hasText: 'Source size' }),
    ).toContainText('%');
    await stroke(page, SIZE, [
      [100 + k * 70, 330],
      [106 + k * 70, 332],
    ]);
    await expect
      .poll(async () => (await clones(page)).flatMap((each) => each.strokes))
      .toHaveLength(k + 1);
  }
  await drawn(page);
  const strokes = (await clones(page)).flatMap((each) => each.strokes);
  for (const [k, i] of order.entries()) {
    const { at, size, angle } = places[i];
    expect(strokes[k].from?.x).toBeCloseTo(at[0] / SIZE[0], 2);
    expect(strokes[k].from?.y).toBeCloseTo(at[1] / SIZE[1], 2);
    expect(strokes[k].fromTransform?.width ?? 100).toBe(size);
    expect(strokes[k].fromTransform?.angle ?? 0).toBe(angle);
  }
  // Taken away, the one before it is copied from.
  await column(page).locator('[data-source-drop]').click();
  await expect(listed).toHaveCount(5);
  await expect(
    column(page).locator('[data-source][aria-pressed="true"]'),
  ).toHaveCount(1);
});

test('what is painted is made weaker and softer after, that stroke alone and an undo each', async ({
  page,
}) => {
  await openBricks(page);
  await takeRetouch(page, 'clone');
  await setLine(page, 'Brush size', 40);
  await setLine(page, 'Softness', 0);
  await press(page, SIZE, [90, 100], { alt: true });
  const scope = (which: 'this' | 'next') =>
    column(page).locator(`[data-stroke-scope="${which}"]`);
  await expect(scope('this')).toBeDisabled();
  await stroke(page, SIZE, [
    [200, 200],
    [240, 205],
  ]);
  await stroke(page, SIZE, [
    [420, 200],
    [460, 205],
  ]);
  await drawn(page);
  await keepPicture(page, 'painted');
  const all = async () => (await clones(page)).flatMap((each) => each.strokes);
  // The next strokes' values are nothing to those there are.
  await setLine(page, 'Strength', 70);
  await drawn(page);
  expect((await all()).map(({ cover }) => cover ?? 100)).toEqual([100, 100]);
  // The first one, by its mark.
  await press(page, SIZE, [200 + 14, 200 - 14]);
  await expect(scope('this')).toHaveAttribute('aria-pressed', 'true');
  await setLine(page, 'Strength', 40);
  await setLine(page, 'Softness', 60);
  await drawn(page);
  const [first, second] = await all();
  expect(first).toMatchObject({ cover: 40, soft: 60 });
  expect(second.cover ?? 100).toBe(100);
  await keepPicture(page, 'weaker');
  // Its brush is 40, and its soft edge 24 more: nothing past that.
  const changed = await apart(page, 'painted', 'weaker', [150, 150, 290, 255]);
  expect(changed.count).toBeGreaterThan(500);
  expect(changed.outside).toBe(0);
  await undo(page);
  await expect.poll(async () => (await all())[0]).toMatchObject({ cover: 40 });
  expect((await all())[0]).not.toHaveProperty('soft');
  await undo(page);
  await expect.poll(async () => (await all())[0].cover ?? 100).toBe(100);
  // The brush is as it was set for the next.
  await scope('next').click();
  await stroke(page, SIZE, [
    [300, 320],
    [340, 325],
  ]);
  await expect.poll(async () => (await all()).length).toBe(3);
  expect((await all())[2].cover).toBe(70);
  await expect(scope('next')).toHaveAttribute('aria-pressed', 'true');
});

test('its source dragged to where something was erased, it goes over that and copies what shows', async ({
  page,
}) => {
  await openBricks(page);
  await takeRetouch(page, 'clone');
  await setLine(page, 'Brush size', 30);
  await setLine(page, 'Softness', 0);
  await press(page, SIZE, [90, 100], { alt: true });
  await stroke(page, SIZE, [
    [200, 200],
    [210, 200],
  ]);
  await drawn(page);
  // A box painted over since, by an agent: one color.
  await call(page, 'retouch', {
    photoId: null,
    kind: 'fill',
    box: [0.6, 0.6, 0.2, 0.25],
    strokes: null,
    by: null,
    stepId: null,
  });
  await drawn(page);
  expect((await retouched(page)).map(({ kind }) => kind)).toEqual([
    'clone',
    'inpaint',
  ]);
  const [from, to] = await Promise.all([
    onScreen(page, SIZE, [90, 100]),
    onScreen(page, SIZE, [420, 290]),
  ]);
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move(...to, { steps: 5 });
  await page.mouse.up();
  await expect
    .poll(async () => (await retouched(page)).map(({ kind }) => kind))
    .toEqual(['inpaint', 'clone']);
  await drawn(page);
  const [, clone] = await retouched(page);
  expect(clone.strokes[0].from?.x).toBeCloseTo(420 / SIZE[0], 1);
  // Nothing of what the brush shows is over it.
  await page.mouse.move(2, 2);
  await expect(page.locator('[data-stroke-live]')).toHaveCount(0);
  const here = await seenIn(page, [190, 190], [220, 210]);
  const there = await seenIn(page, [410, 280], [440, 300]);
  expect(await astray(page, here, there)).toBe(0);
  await undo(page);
  await expect
    .poll(async () => (await retouched(page)).map(({ kind }) => kind))
    .toEqual(['clone', 'inpaint']);
});

test('an agent that says the same of a source makes the same, to the byte', async ({
  page,
}) => {
  await openBricks(page);
  for (const kind of ['clone', 'heal'] as const) {
    await takeRetouch(page, kind);
    await setLine(page, 'Brush size', 60);
    // As soft as an agent's.
    await setLine(page, 'Softness', 50);
    await press(page, SIZE, [180, 130], { alt: true });
    await setLine(page, 'Source size', 140);
    await setLine(page, 'Source angle', 25);
    await column(page).locator('[data-source-flip="across"]').click();
    await stroke(page, SIZE, [
      [400, 260],
      [440, 270],
    ]);
    await expect(strokesOver(page)).toHaveCount(1);
    await drawn(page);
    const byHand = await exported(page);
    const [{ strokes, values }] = await retouched(page);
    await undo(page);
    await expect.poll(() => retouched(page)).toEqual([]);
    const [{ size, points, from, fromTransform }] = strokes;
    await call(page, 'retouch', {
      photoId: null,
      kind,
      strokes: [
        { size, points, from: [from?.x ?? 0, from?.y ?? 0], fromTransform },
      ],
      box: null,
      by: null,
      stepId: null,
    });
    const byAgent = await exported(page);
    expect((await retouched(page))[0].values).toEqual(values);
    expect(byAgent.bytes.equals(byHand.bytes), kind).toBe(true);
    await undo(page);
    await expect.poll(() => retouched(page)).toEqual([]);
  }
});

test('by the keyboard alone: where to copy from is said, and it is painted elsewhere', async ({
  page,
}) => {
  await openBricks(page);
  await takeRetouch(page, 'clone');
  const cross = page.locator('[data-area-cross]');
  await column(page).locator('[data-source-set]').focus();
  await page.keyboard.press('Enter');
  await retouchStage(page).focus();
  await page.keyboard.press('Enter');
  await expect(cross).toBeVisible();
  for (let i = 0; i < 5; i++) await page.keyboard.press('Shift+ArrowLeft');
  await page.keyboard.press('Enter');
  await expect(column(page).locator('[data-source]')).toHaveCount(1);
  for (let i = 0; i < 4; i++) await page.keyboard.press('Shift+ArrowDown');
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await clones(page)).length).toBe(1);
  const [{ strokes }] = await clones(page);
  expect(strokes[0].from?.x).toBeCloseTo(0.5 - 100 / SIZE[0], 1);
  expect(strokes[0].points[1]).toBeCloseTo(0.5 + 80 / SIZE[1], 1);
  await page.keyboard.press('Escape');
  await expect(cross).toHaveCount(0);
});

/** A photo to copy from: no two places of it the same. */
const OTHER: XY = [800, 700];
const otherAt = (x: number, y: number): Rgb => [
  (x * 3) % 256,
  (y * 5) % 256,
  40 + ((x * 7 + y * 11) % 200),
];
const pngOf = (name: string, [w, h]: XY, at: typeof otherAt) => ({
  name,
  mimeType: 'image/png',
  buffer: pixelPng(w, h, at),
});

/** The photos its layers' strokes copy from, as an agent reads them. */
const fromOther = async (page: Page) => {
  const { layers } = (await call(page, 'get_photo', {
    photoId: null,
    detail: 'layers',
  })) as { layers: { fromPhoto?: string }[] };
  return layers.flatMap(({ fromPhoto }) => fromPhoto ?? []);
};

test.describe('from another photo', () => {
  test.use({ diskProfile: true });

  test('a place put on it is copied from here, pixel for pixel, cropped since and opened again', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await start(page);
    const other = await openFromDisk(page, pngOf('other.png', OTHER, otherAt));
    await call(page, 'show', { what: 'home', photoId: null });
    await openFromDisk(page, pngOf('bricks.png', SIZE, bricksAt));
    await settle(page);
    const show = async (name: string) => {
      await page
        .locator('[data-strip]')
        .getByRole('button', { name, exact: true })
        .click();
      await expect(
        ui(page).stage.getByText(name, { exact: true }),
      ).toBeVisible();
      await settle(page);
    };
    await takeRetouch(page, 'clone');
    await setLine(page, 'Brush size', 40);
    await setLine(page, 'Softness', 0);
    await show('other.png');
    await takeRetouch(page, 'clone');
    await press(page, OTHER, [300, 200], { alt: true });
    await show('bricks.png');
    // The stamp is in the hand here still: it copies from there now.
    const listed = column(page).locator('[data-source]');
    await expect(listed).toHaveAccessibleName(/on “other\.png”/);
    await expect(listed).toHaveAttribute('aria-pressed', 'true');
    // Its plane is no plane of this photo.
    await expect(column(page).locator('[data-plane-switch]')).toHaveCount(0);
    await page.mouse.move(...(await onScreen(page, SIZE, [250, 200])));
    await expect(page.locator('[data-stroke-live="copy"]')).toHaveCount(1);
    await stroke(
      page,
      SIZE,
      [
        [250, 200],
        [290, 205],
      ],
      { hold: true },
    );
    const box: [XY, XY] = [
      [225, 175],
      [315, 230],
    ];
    const live = await seenIn(page, ...box);
    await page.mouse.up();
    await page.mouse.move(2, 2);
    await drawn(page);
    expect(await astray(page, live, await seenIn(page, ...box))).toBe(0);

    await keepPicture(page, 'painted');
    const places: XY[] = [
      [250, 200],
      [262, 190],
      [290, 212],
      [240, 208],
    ];
    const [{ strokes }] = await clones(page);
    const from = strokes[0].from ?? { x: 0, y: 0 };
    const [dx, dy] = [
      Math.round(from.x * OTHER[0] - strokes[0].points[0] * SIZE[0]),
      Math.round(from.y * OTHER[1] - strokes[0].points[1] * SIZE[1]),
    ];
    expect([Math.abs(dx - 50), Math.abs(dy)].every((off) => off <= 1)).toBe(
      true,
    );
    const colors = await pixelsOf(page, 'painted', places);
    expect(colors.map((color) => color.slice(0, 3))).toEqual(
      places.map(([x, y]) => otherAt(x + dx, y + dy)),
    );

    const painted = await exported(page);
    // Said by an agent it is the same.
    const said = (await clones(page))[0].values;
    expect(await fromOther(page)).toEqual([other]);
    await undo(page);
    await expect.poll(() => clones(page)).toEqual([]);
    await call(page, 'retouch', {
      photoId: null,
      kind: 'clone',
      strokes: [
        {
          size: strokes[0].size,
          points: strokes[0].points,
          from: [from.x, from.y],
        },
      ],
      box: null,
      by: null,
      stepId: null,
      fromPhoto: other,
    });
    expect(await fromOther(page)).toEqual([other]);
    // As hard as that one was.
    await call(page, 'set_values', {
      photoId: null,
      stepId: (await clones(page))[0].id,
      values: { strokes: said.strokes },
      props: null,
    });
    expect((await exported(page)).bytes.equals(painted.bytes)).toBe(true);

    // Cropped and turned there, and drawn again here.
    await addLayer(
      page,
      'layer:crop',
      {
        area: { x: 0.2, y: 0.1, width: 0.7, height: 0.8 },
        aspect: 'free',
      },
      null,
      other,
    );
    await call(page, 'straighten', { photoId: other, by: 'right' });
    await drawn(page);
    expect((await exported(page)).bytes.equals(painted.bytes)).toBe(true);

    const project = await savedProject(page);
    // Kept once it rests.
    await page.waitForTimeout(1500);
    await reopened(page);
    expect((await exported(page)).bytes.equals(painted.bytes)).toBe(true);

    await call(page, 'show', { what: 'home', photoId: null });
    await openWithPicker(page, [project]);
    await expect(ui(page).stage).toBeVisible();
    await idle(page);
    expect((await exported(page)).bytes.equals(painted.bytes)).toBe(true);
  });
});

/** A wall going away to the right: its corners, and where a place on it (0–1) is on the photo. */
const CORNERS: XY[] = [
  [120, 60],
  [520, 130],
  [520, 290],
  [120, 360],
];
const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = CORNERS;
/** From places on the wall to the photo's pixels, row by row. */
const wallMap = (() => {
  const [dx, dy] = [x0 - x1 + x2 - x3, y0 - y1 + y2 - y3];
  const [ax, ay, bx, by] = [x1 - x2, y1 - y2, x3 - x2, y3 - y2];
  const whole = ax * by - bx * ay;
  const g = (dx * by - bx * dy) / whole;
  const h = (ax * dy - dx * ay) / whole;
  return [
    [x1 - x0 + g * x1, x3 - x0 + h * x3, x0],
    [y1 - y0 + g * y1, y3 - y0 + h * y3, y0],
    [g, h, 1],
  ];
})();
const cross = (a: number[], b: number[]) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const wallBack = (() => {
  const [r0, r1, r2] = wallMap;
  const [c0, c1, c2] = [cross(r1, r2), cross(r2, r0), cross(r0, r1)];
  return [0, 1, 2].map((i) => [c0[i], c1[i], c2[i]]);
})();
const through = (map: number[][], x: number, y: number): XY => {
  const [a, b, w] = map.map((row) => row[0] * x + row[1] * y + row[2]);
  return [a / w, b / w];
};
/** Ten bricks along it, twelve rows: whether a place on the photo is mortar. */
const isMortar = (x: number, y: number) => {
  const [u, v] = through(wallBack, x + 0.5, y + 0.5);
  const row = Math.floor(v * 12);
  const along = u * 10 + (row & 1 ? 0.5 : 0);
  return v * 12 - row < 0.16 || along - Math.floor(along) < 0.08;
};

/** A stain where the wall is far, and four bricks nearer, where it is half again as large. */
const [STAIN, NEARER] = [0.75, 0.35].map((along) =>
  through(wallMap, along, 6.5 / 12).map(Math.floor),
) as [XY, XY];
const openStained = (page: Page) =>
  openPixels(
    page,
    SIZE,
    (x, y) =>
      Math.hypot(x - STAIN[0], y - STAIN[1]) < 16
        ? [20, 20, 20]
        : isMortar(x, y)
          ? [225, 220, 210]
          : [150, 70, 60],
    'wall.png',
  );

/** The plane, its corners dragged onto the wall's. */
async function planeOnWall(page: Page) {
  await column(page).locator('[data-plane-switch]').click();
  const corners = page.locator('[data-plane-corner]');
  await expect(corners).toHaveCount(4);
  for (const [i, at] of CORNERS.entries()) {
    const handle = await corners.nth(i).boundingBox();
    if (!handle) throw new Error('no corner');
    await page.mouse.move(
      handle.x + handle.width / 2,
      handle.y + handle.height / 2,
    );
    await page.mouse.down();
    // A corner is between pixels: the pointer's own place is one's middle.
    const [x, y] = await onScreen(page, SIZE, [at[0] - 0.5, at[1] - 0.5]);
    await page.mouse.move(x, y, { steps: 4 });
    await page.mouse.up();
  }
}

/** Places round the stain that aren't as the wall goes on there, to a pixel and a half. */
async function offTheWall(page: Page) {
  const places: XY[] = [];
  for (let y = -20; y <= 20; y++) {
    for (let x = -20; x <= 20; x++) {
      if (x * x + y * y <= 400) places.push([STAIN[0] + x, STAIN[1] + y]);
    }
  }
  await keepPicture(page, 'mended');
  const colors = await pixelsOf(page, 'mended', places);
  /** Whether mortar (or brick) is that near on the wall as it was. */
  const near = ([x, y]: XY, mortar: boolean) => {
    for (let a = 0; a < 16; a++) {
      const turn = (a / 16) * 2 * Math.PI;
      for (const r of [0, 0.75, 1.5]) {
        if (
          isMortar(x + r * Math.cos(turn), y + r * Math.sin(turn)) === mortar
        ) {
          return true;
        }
      }
    }
    return false;
  };
  return places.filter((at, i) => {
    const [, g] = colors[i];
    // Between the two is an edge: either is near.
    if (g > 110 && g < 180) return false;
    return !near(at, g >= 180);
  });
}
/** What was seen under the hand, round the stain. */
const ROUND: [XY, XY] = [
  [STAIN[0] - 32, STAIN[1] - 32],
  [STAIN[0] + 32, STAIN[1] + 32],
];

test('along a wall what is copied comes in as small as the wall is there, its courses going on', async ({
  page,
}) => {
  await openStained(page);
  await takeRetouch(page, 'clone');
  await setLine(page, 'Brush size', 50);
  await setLine(page, 'Softness', 0);
  await planeOnWall(page);
  await press(page, SIZE, NEARER, { alt: true });
  // The plane says how large: there is nothing to set.
  await expect(column(page).locator('[data-turn-lines]')).toHaveCount(0);
  await stroke(page, SIZE, [STAIN], { hold: true });
  const live = await seenIn(page, ...ROUND);
  await page.mouse.up();
  await page.mouse.move(2, 2);
  await drawn(page);
  expect(await astray(page, live, await seenIn(page, ...ROUND), 30)).toBe(0);
  expect(await offTheWall(page)).toEqual([]);
  const [{ values }] = await clones(page);
  expect((values.planeTop as { x1: number }).x1).toBeCloseTo(0.2, 2);
});

test('a patch goes along the wall too, and straight across again', async ({
  page,
}) => {
  await openStained(page);
  await takeRetouch(page, 'patch');
  await stroke(
    page,
    SIZE,
    Array.from(
      { length: 17 },
      (_, i): XY => [
        STAIN[0] + 20 * Math.cos((i * Math.PI) / 8),
        STAIN[1] + 20 * Math.sin((i * Math.PI) / 8),
      ],
    ),
  );
  await expect(page.locator('[data-patch-edge]')).toBeVisible();
  await planeOnWall(page);
  // What is drawn over the photo isn't what is compared.
  await page.addStyleTag({
    content:
      '[data-patch-edge], [data-plane-corners] { opacity: 0 !important }',
  });
  await stroke(page, SIZE, [STAIN, NEARER], { hold: true });
  const live = await seenIn(page, ...ROUND);
  await page.mouse.up();
  await page.mouse.move(2, 2);
  const patch = async () =>
    (await retouched(page)).find(({ kind }) => kind === 'patch')?.values;
  await expect
    .poll(async () => (await patch())?.planeTop)
    .toMatchObject({ x1: expect.closeTo(0.2, 2) });
  await drawn(page);
  expect(await astray(page, live, await seenIn(page, ...ROUND), 30)).toBe(0);
  expect(await offTheWall(page)).toEqual([]);

  await column(page).locator('[data-plane-switch]').click();
  await expect
    .poll(async () => (await patch())?.planeTop)
    .toMatchObject({ x1: 0, x2: 1 });
  await expect(page.locator('[data-plane-corner]')).toHaveCount(0);
  await drawn(page);
  // As large as where it is from, it isn't the wall's.
  expect((await offTheWall(page)).length).toBeGreaterThan(20);
});
