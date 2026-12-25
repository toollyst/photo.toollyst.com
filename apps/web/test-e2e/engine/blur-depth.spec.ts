import type { Page } from '@playwright/test';

import { clearPng, expect, pixelPng, test } from '../fixtures';
import {
  addLayer,
  exported,
  openImage,
  output,
  setValues,
  start,
  undo,
} from './agent';
import { startWithEveryModel } from './every-model';

/*
 * A blur by depth, the depth model stood in for (docs/build S-16): what is
 * in focus never colors what is not, on pictures whose answer is known; and
 * the depth is the photo's own, so a crop, a turn or another color changes
 * neither what is in focus nor how often the model is run.
 */

test.describe.configure({ timeout: 120_000 });

type Blur = Record<string, unknown>;
type Added = { stepId: string };
const DEPTH: Blur = {
  method: 'depth',
  focalDepth: 0,
  depthRange: 15,
  depthFade: 30,
};

/** Runs `look` in the page on the photo's file: its RGBA and size. */
async function looked<T, A>(
  page: Page,
  look: (
    picture: { data: Uint8ClampedArray; width: number; height: number },
    given: A,
  ) => T,
  given: A,
  photoId: string | null = null,
): Promise<T> {
  const file = await exported(page, { photoId });
  expect(file.mimeType).toBe('image/png');
  return page.evaluate(
    async ({ data, look, given }) => {
      const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
      const bitmap = await createImageBitmap(new Blob([bytes]), {
        premultiplyAlpha: 'none',
      });
      const { width, height } = bitmap;
      const canvas = new OffscreenCanvas(width, height);
      const context = canvas.getContext(
        '2d',
      ) as OffscreenCanvasRenderingContext2D;
      context.drawImage(bitmap, 0, 0);
      const picture = context.getImageData(0, 0, width, height);
      return new Function(
        'picture',
        'given',
        `return (${look})(picture, given)`,
      )(picture, given);
    },
    { data: file.base64, look: String(look), given: given as unknown },
  ) as Promise<T>;
}

type Kept = {
  kept?: Record<
    string,
    { data: Uint8ClampedArray; width: number; height: number }
  >;
};

/** The photo's pixels, kept in the page under `name` to compare others with. */
const keep = (page: Page, name: string, photoId: string | null = null) =>
  looked(
    page,
    ({ data, width, height }, name) => {
      const page = globalThis as Kept;
      page.kept = { ...page.kept, [name]: { data, width, height } };
    },
    name,
    photoId,
  );

/**
 * The most the photo differs from what was kept as `name` in a channel, for
 * the pixels `edge` in from its sides: `x`, `y` of it is `at` of that one.
 */
const apart = (
  page: Page,
  name: string,
  at: { a: number; b: number; c: number; d: number; e: number; f: number },
  edge: number,
) =>
  looked(
    page,
    ({ data, width, height }, { name, at, edge }) => {
      const was = (globalThis as Kept).kept?.[name];
      if (!was) throw new Error('nothing kept');
      let most = 0;
      let seen = 0;
      for (let y = edge; y < height - edge; y++) {
        for (let x = edge; x < width - edge; x++) {
          const u = at.a * x + at.c * y + at.e;
          const v = at.b * x + at.d * y + at.f;
          seen++;
          for (let c = 0; c < 4; c++) {
            const off = Math.abs(
              data[(y * width + x) * 4 + c] -
                was.data[(v * was.width + u) * 4 + c],
            );
            if (off > most) most = off;
          }
        }
      }
      return { most, seen };
    },
    { name, at, edge },
  );
const ASIS = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };

const DISC = { width: 2331, height: 1554, round: 390 };

/** An even disc on an even wall. */
const disc = (color: number, wall: number) => ({
  name: 'disc.png',
  mimeType: 'image/png',
  buffer: pixelPng(DISC.width, DISC.height, (x, y) => {
    const away = Math.hypot(
      x + 0.5 - DISC.width / 2,
      y + 0.5 - DISC.height / 2,
    );
    const value = away < DISC.round ? color : wall;
    return [value, value, value];
  }),
});

for (const { color, wall, radius } of [
  { color: 30, wall: 220, radius: 3 },
  { color: 220, wall: 40, radius: 1.5 },
  { color: 220, wall: 40, radius: 3 },
]) {
  test(`a disc of ${color} in focus leaves nothing of itself on a wall of ${wall} blurred ${radius} %`, async ({
    page,
  }) => {
    await startWithEveryModel(page, {
      items: ['depth'],
      nearness: color < wall ? '-(r + g + b)' : 'r + g + b',
    });
    await openImage(page, disc(color, wall));
    await addLayer(page, 'layer:blur', { ...DEPTH, radius });
    const off = await looked(
      page,
      ({ data, width, height }, { round, color, wall }) => {
        let [outside, inside] = [0, 0];
        for (let y = 0, p = 0; y < height; y++) {
          for (let x = 0; x < width; x++, p += 4) {
            const away =
              Math.hypot(x + 0.5 - width / 2, y + 0.5 - height / 2) - round;
            const own = away < 0 ? color : wall;
            if (Math.abs(data[p] - own) <= 3) continue;
            if (away < 0) inside = Math.max(inside, -away);
            else outside = Math.max(outside, away);
          }
        }
        return { outside, inside };
      },
      { round: DISC.round, color, wall },
    );
    expect(off.outside).toBeLessThanOrEqual(1);
    expect(off.inside).toBeLessThanOrEqual(1);
  });
}

/** Stripes four pixels wide going away up the picture. */
const FLOOR = { width: 1050, height: 840 };
const stripes = {
  name: 'floor.png',
  mimeType: 'image/png',
  buffer: pixelPng(FLOOR.width, FLOOR.height, (x) => {
    const value = (x >> 2) % 2 ? 150 : 90;
    return [value, value, value];
  }),
};

/** How much of the stripes' contrast is left in each row, and the most uneven a row of it is. */
const contrast = (page: Page) =>
  looked(
    page,
    ({ data, width, height }) => {
      const rows: number[] = [];
      let uneven = 0;
      for (let y = 0; y < height; y++) {
        const parts: number[] = [];
        for (let from = 96; from + 80 <= width - 96; from += 80) {
          let sum = 0;
          for (let x = from; x < from + 80; x += 8) {
            sum +=
              data[(y * width + x + 5) * 4] - data[(y * width + x + 1) * 4];
          }
          parts.push(sum / 10 / 60);
        }
        const mean = parts.reduce((a, b) => a + b, 0) / parts.length;
        rows.push(mean);
        const spread = parts.reduce((a, b) => a + (b - mean) ** 2, 0);
        uneven = Math.max(uneven, Math.sqrt(spread / parts.length));
      }
      return { rows, uneven };
    },
    null,
  );

test('a floor going away is blurred as slowly as its depth, evenly along each row', async ({
  page,
}) => {
  await startWithEveryModel(page, { items: ['depth'], nearness: 'y / h' });
  await openImage(page, stripes);
  // What a quarter of the strength leaves of the stripes, all over.
  const { stepId } = (await addLayer(page, 'layer:blur', {
    method: 'lens',
    radius: 1,
  })) as Added;
  const quarter = (await contrast(page)).rows[FLOOR.height / 2];
  await setValues(page, stepId, { ...DEPTH, radius: 4 });
  const { rows, uneven } = await contrast(page);
  // By the depth as it is, a hundredth at each end left out: 100 at the top.
  const amount = (y: number) => {
    const depth = ((0.99 - y / FLOOR.height) / 0.98) * 100;
    const off = Math.min(1, Math.max(0, (depth - 15) / 30));
    return off * off * (3 - 2 * off);
  };
  const slowly = rows.map((_, y) =>
    Math.max(quarter, 1 - 4 * amount(y) * (1 - quarter)),
  );
  /** Up from the bottom: over how many rows the most of it goes. */
  const height = (of: number[]) => {
    const up = [...of].reverse();
    const under = (left: number) => up.findIndex((each) => each < left);
    return under(quarter + 0.1) - under(0.9);
  };
  expect(height(slowly)).toBeGreaterThan(30);
  expect(height(rows)).toBeGreaterThanOrEqual(height(slowly) * 0.95);
  expect(uneven).toBeLessThanOrEqual(0.03);
});

/** A dark photo with lights in it, clear in places, the lowest tenth nearest. */
const night = {
  name: 'night.png',
  mimeType: 'image/png',
  buffer: clearPng(600, 600, (x, y) => {
    const lit = (x % 60) - 30;
    const isLight = Math.hypot(lit, (y % 60) - 30) < 3;
    const alpha = x > 380 && y > 60 && y < 300 ? (x > 480 ? 0 : 128) : 255;
    return isLight ? [250, 246, 235, alpha] : [24, 20, 30, alpha];
  }),
};

for (const highlights of [50, 100]) {
  test(`all blurred, lights bloom and what is clear stays as a plain lens blur has it, brightness ${highlights}`, async ({
    page,
  }) => {
    await startWithEveryModel(page, {
      items: ['depth'],
      nearness: 'y / h > 0.9 ? 1 : 0',
    });
    await openImage(page, night);
    const values = { radius: 2, highlights };
    const { stepId } = (await addLayer(page, 'layer:blur', {
      ...values,
      method: 'lens',
    })) as Added;
    await keep(page, 'lens');
    await setValues(page, stepId, { ...DEPTH, ...values });
    // Over what is in focus, further than the blur reaches.
    const most = await looked(
      page,
      ({ data, width }) => {
        const was = (globalThis as Kept).kept?.lens?.data;
        if (!was) throw new Error('nothing kept');
        let [color, alpha] = [0, 0];
        for (let p = 0; p < width * 480 * 4; p += 4) {
          alpha = Math.max(alpha, Math.abs(data[p + 3] - was[p + 3]));
          // Nearly clear, a color is a step or two of nothing.
          if (was[p + 3] < 16) continue;
          for (let c = 0; c < 3; c++)
            color = Math.max(color, Math.abs(data[p + c] - was[p + c]));
        }
        return { color, alpha };
      },
      null,
    );
    expect(most.alpha).toBeLessThanOrEqual(1);
    expect(most.color).toBeLessThanOrEqual(3);
  });
}

/**
 * Blocks of their own colors, the darker the nearer: not far apart, so that
 * the lens's own rounding, another along rows than down columns (N-18), is
 * under what is looked for.
 */
const WIDTH = 900;
const HEIGHT = 600;
const blocks = {
  name: 'blocks.png',
  mimeType: 'image/png',
  buffer: pixelPng(WIDTH, HEIGHT, (x, y) => {
    const [i, j] = [Math.floor(x / 90), Math.floor(y / 75)];
    const value = 110 + ((i * 53 + j * 31) % 11) * 4;
    return [value, value + ((x >> 3) % 2) * 3, 255 - value];
  }),
};
const SPOT = {
  strokes: [
    {
      points: [0.4, 0.4, 0.42, 0.4],
      size: 4,
      color: '#000000',
      source: { x: 0.45, y: 0.62 },
    },
  ],
};

test('cropped, turned and mirrored it is the part it was, the model asked once', async ({
  page,
}) => {
  const model = await startWithEveryModel(page, {
    items: ['depth'],
    nearness: '-r',
  });
  await openImage(page, blocks);
  await addLayer(page, 'layer:adjust', { exposure: 12, saturation: -20 });
  await addLayer(page, 'layer:heal', SPOT);
  const { stepId } = (await addLayer(page, 'layer:blur', {
    ...DEPTH,
    radius: 1,
    focalDepth: 40,
  })) as Added;
  await keep(page, 'whole');
  expect(model.runs).toEqual({ depth: 1 });
  // What the blur reaches, and what the finer depth looks round.
  const EDGE = 30;

  await addLayer(page, 'layer:crop', {
    area: { x: 0.2, y: 0.1, width: 0.6, height: 0.8 },
  });
  const cropped = await apart(page, 'whole', { ...ASIS, e: 180, f: 60 }, EDGE);
  expect(cropped.seen).toBe((540 - 2 * EDGE) * (480 - 2 * EDGE));
  expect(cropped.most).toBeLessThanOrEqual(3);

  await addLayer(page, 'layer:transform', { rotate: 90, flipH: true });
  const { width, height } = await output(page);
  expect([width, height]).toEqual([480, 540]);
  // Mirrored, then a quarter turn: across is up the photo, down is leftward.
  const turned = await apart(
    page,
    'whole',
    { a: 0, b: -1, c: -1, d: 0, e: 180 + 539, f: 60 + 479 },
    EDGE,
  );
  expect(turned.most).toBeLessThanOrEqual(3);
  expect(model.runs).toEqual({ depth: 1 });

  // Another color under it, or another focus: the same answer.
  await setValues(page, stepId, { focalDepth: 60, radius: 0.5 });
  await output(page);
  await undo(page);
  await output(page);
  expect(model.runs).toEqual({ depth: 1 });
});

test('something put in the picture is looked at with it', async ({ page }) => {
  const model = await startWithEveryModel(page, {
    items: ['depth'],
    nearness: '-r',
  });
  await openImage(page, blocks);
  await addLayer(page, 'layer:blur', DEPTH);
  await output(page);
  expect(model.runs).toEqual({ depth: 1 });
  await start(page);
  await openImage(page, blocks);
  await addLayer(page, 'layer:shape', { fill: '#ff0000' });
  await addLayer(page, 'layer:blur', DEPTH);
  await output(page);
  // A crop then cuts what the model is shown.
  await addLayer(page, 'layer:crop', {
    area: { x: 0.2, y: 0.1, width: 0.6, height: 0.8 },
  });
  await output(page);
  expect(model.runs).toEqual({ depth: 3 });
});
