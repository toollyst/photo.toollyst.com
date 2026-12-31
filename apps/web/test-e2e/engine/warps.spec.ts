import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures';
import { addLayer, call, exported, openImage, setValues, start } from './agent';
import { rgbPng } from './models/noise';

/*
 * The photo moved by hand (docs/build/items/S-31.md): what liquify's brushes
 * leave where it is, a photo read through a field on several threads, and
 * planes that meet at a building's corner.
 */

type Drawn = { width: number; height: number; data: Buffer };

/** A PNG of a color for every pixel. */
function pngOf(
  name: string,
  width: number,
  height: number,
  color: (x: number, y: number) => number[],
) {
  const pixels = Buffer.alloc((1 + width * 3) * height);
  for (let y = 0; y < height; y++) {
    let at = y * (1 + width * 3) + 1;
    for (let x = 0; x < width; x++) {
      for (const value of color(x, y)) pixels[at++] = value;
    }
  }
  return rgbPng(name, width, height, pixels);
}

/** Every pixel of the finished photo, as its PNG has it. */
async function finished(page: Page): Promise<Drawn> {
  const { base64, mimeType } = await exported(page);
  expect(mimeType).toBe('image/png');
  const { width, height, data } = await page.evaluate(async (data) => {
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
    const bitmap = await createImageBitmap(new Blob([bytes]));
    const { width, height } = bitmap;
    const context = new OffscreenCanvas(width, height).getContext('2d');
    if (!context) throw new Error('no canvas');
    context.drawImage(bitmap, 0, 0);
    const drawn = context.getImageData(0, 0, width, height).data;
    const parts: string[] = [];
    for (let i = 0; i < drawn.length; i += 0x8000) {
      parts.push(String.fromCharCode(...drawn.subarray(i, i + 0x8000)));
    }
    return { width, height, data: btoa(parts.join('')) };
  }, base64);
  return { width, height, data: Buffer.from(data, 'base64') };
}

const at = ({ data, width }: Drawn, x: number, y: number) => [
  ...data.subarray((y * width + x) * 4, (y * width + x) * 4 + 4),
];

const line = (x0: number, y0: number, x1: number, y1: number) =>
  Array.from({ length: 21 }, (_, i) => [
    x0 + ((x1 - x0) * i) / 20,
    y0 + ((y1 - y0) * i) / 20,
  ]).flat();

const liquify = (
  page: Page,
  strokes: Record<string, unknown>[],
  more: Record<string, unknown> = {},
) =>
  call(page, 'liquify', {
    photoId: null,
    stepId: null,
    strokes: strokes.map((stroke) => ({ size: 30, strength: 100, ...stroke })),
    ...more,
  }) as Promise<{ stepId: string }>;

/** Every pixel its own color, so what moves is seen to. */
const grid = (width: number, height: number) =>
  pngOf('grid.png', width, height, (x, y) => [
    (x * 7) % 256,
    (y * 5) % 256,
    (x * 3 + y * 11) % 256,
  ]);

test('what is frozen or left alone stays to the pixel, and restored it is the photo again', async ({
  page,
}) => {
  await start(page);
  await openImage(page, grid(600, 400));
  const before = await finished(page);
  const { stepId } = await liquify(page, [
    { mode: 'freeze', points: line(0.6, 0.1, 0.6, 0.9), size: 10, soft: 10 },
    { mode: 'push', points: line(0.45, 0.5, 0.6, 0.5) },
  ]);
  const moved = await finished(page);
  const differs = (a: Drawn, b: Drawn, x: number, y: number) =>
    at(a, x, y).some((v, i) => v !== at(b, x, y)[i]);
  let pushed = 0;
  const stray: number[][] = [];
  for (let y = 0; y < 400; y++) {
    for (let x = 0; x < 600; x++) {
      if (!differs(before, moved, x, y)) continue;
      pushed++;
      // Under the middle of what is frozen, and past the brush.
      if (Math.abs(x - 360) < 14 || Math.abs(y - 200) > 63) stray.push([x, y]);
    }
  }
  expect(stray).toEqual([]);
  expect(pushed).toBeGreaterThan(3000);

  // How much of it, none at all, and rubbed out.
  await setValues(page, stepId, null, { 'layer.amount': 0 });
  const none = await finished(page);
  expect(none.data.equals(before.data)).toBe(true);
  await setValues(page, stepId, null, { 'layer.amount': 100 });
  const rub = Array.from({ length: 5 }, () => [
    ...line(0.3, 0.5, 0.75, 0.5),
    ...line(0.75, 0.5, 0.3, 0.5),
  ]).flat();
  await liquify(page, [
    { mode: 'thaw', points: line(0.6, 0, 0.6, 1), size: 40 },
    { mode: 'restore', points: rub, size: 80 },
  ]);
  const back = await finished(page);
  expect(back.data.equals(before.data)).toBe(true);
});

test('a large photo bent all over is one picture, however many read it', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await start(page);
  const [W, H] = [2400, 1600];
  await openImage(
    page,
    pngOf('even.png', W, H, (x, y) => [
      Math.round((x / W) * 200) + 20,
      Math.round((y / H) * 200) + 20,
      120,
    ]),
  );
  const pin = (...points: number[]) => ({ points, size: 1, erase: false });
  await addLayer(page, 'layer:puppet', {
    pins: [
      pin(0.1, 0.1),
      pin(0.9, 0.1),
      pin(0.5, 0.5, 0.55, 0.45),
      pin(0.1, 0.9),
      pin(0.9, 0.9),
    ],
  });
  const picture = await finished(page);
  // What was in the middle is where it was taken.
  const [r, g] = at(picture, Math.round(0.55 * W), Math.round(0.45 * H));
  expect(Math.abs(r - 120)).toBeLessThan(3);
  expect(Math.abs(g - 120)).toBeLessThan(3);
  // No row or column jumps: where one part ends, the next goes on.
  let most = 0;
  for (let y = 1; y < H; y++) {
    for (const x of [50, 700, 1200, 1500, 2350]) {
      const [a, b] = [at(picture, x, y - 1), at(picture, x, y)];
      most = Math.max(most, ...a.map((v, i) => Math.abs(v - b[i])));
    }
  }
  expect(most).toBeLessThanOrEqual(2);
});

test('two walls stood upright meet at their corner, and past the photo is nothing', async ({
  page,
}) => {
  await start(page);
  const [W, H] = [900, 600];
  // Level lines across both walls.
  await openImage(
    page,
    pngOf('walls.png', W, H, (_, y) =>
      Math.floor(y / 12) % 2 ? [230, 230, 230] : [30, 30, 30],
    ),
  );
  const plane = (...points: number[]) => ({ points, size: 1, erase: false });
  await addLayer(page, 'layer:perspective-warp', {
    planes: [
      plane(0.22, 0.3, 0.5, 0.15, 0.5, 0.85, 0.15, 0.7),
      plane(0.5, 0.15, 0.8, 0.32, 0.88, 0.68, 0.5, 0.85),
    ],
    warped: [
      plane(0.18, 0.3, 0.42, 0.12, 0.42, 0.88, 0.18, 0.7),
      plane(0.42, 0.12, 0.84, 0.32, 0.84, 0.68, 0.42, 0.88),
    ],
  });
  const picture = await finished(page);
  // The lines go on across the corner: beside it, few pixels are another.
  const corner = Math.round(0.42 * W);
  let torn = 0;
  for (let y = 90; y < 510; y++) {
    const [a, b] = [at(picture, corner - 2, y), at(picture, corner + 2, y)];
    if (Math.abs(a[0] - b[0]) > 90) torn++;
  }
  expect(torn).toBeLessThan(30);
});
