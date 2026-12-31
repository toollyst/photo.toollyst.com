import { expect, pixelPng, test } from '../fixtures';
import { addLayer, openImage, output, start } from './agent';
import { ASIS, apart, keep } from './areas/looked';

/*
 * The blurs that have a place, a way or a line on the photo (docs/build
 * S-16, criterion 11): cropped, turned and mirrored after, what is left is
 * the part it was, but for what the pixels past the crop's edge blur into.
 */

test.describe.configure({ timeout: 120_000 });

const WIDE = 900;
const HIGH = 600;

/**
 * Soft waves of three colors with a grid over them: all of it tells where it
 * is. No lines of full contrast: a copy blurred at a smaller size
 * (`render/blur.ts`) reads those a little apart as its pixels fall on them.
 */
const waves = {
  name: 'waves.png',
  mimeType: 'image/png',
  buffer: pixelPng(WIDE, HIGH, (x, y) => {
    const line = x % 60 < 2 || y % 60 < 2 ? 40 : 0;
    return [
      Math.round(118 + 90 * Math.sin(x / 23 + y / 61) + line),
      Math.round(118 + 90 * Math.sin(x / 47 - y / 19) + line),
      Math.round(118 + 90 * Math.cos((x + y) / 37) + line),
    ];
  }),
};

type Case = {
  values: Record<string, unknown>;
  /** Pixels a pixel is blurred from, at the most. */
  reach: number;
};

const PLACED: Record<string, Case> = {
  'tilt-shift': {
    values: {
      radius: 1.5,
      centerX: 45,
      centerY: 40,
      focus: 8,
      fade: 12,
      angle: 20,
    },
    reach: 20,
  },
  iris: {
    values: {
      radius: 1.5,
      centerX: 55,
      centerY: 45,
      focus: 12,
      fade: 15,
      angle: 20,
      stretch: 150,
    },
    reach: 20,
  },
  field: {
    values: {
      radius: 1.5,
      pins: [
        { x: 0.3, y: 0.4, blur: 0 },
        { x: 0.75, y: 0.7, blur: 100 },
        // Cropped off, and still what blurs what is left.
        { x: 0.05, y: 0.95, blur: 60 },
      ],
    },
    reach: 20,
  },
  motion: { values: { distance: 4, angle: 30 }, reach: 30 },
  path: {
    values: {
      distance: 4,
      path: [
        {
          closed: false,
          // Bent gently: past a tight bend the way it goes jumps, and where
          // it does is told only to its grid's 8 pixels (`path-blur.ts`).
          points: [
            { x: 0.1, y: 0.3, out: { x: 0.35, y: 0.3 } },
            { x: 0.85, y: 0.6, in: { x: 0.6, y: 0.6 } },
          ],
        },
      ],
    },
    reach: 30,
  },
  spin: { values: { spin: 4, centerX: 45, centerY: 55 }, reach: 40 },
  zoom: { values: { zoom: 5, centerX: 45, centerY: 55 }, reach: 40 },
};

for (const [method, { values, reach }] of Object.entries(PLACED)) {
  test(`${method}: cropped, turned and mirrored it is the part it was`, async ({
    page,
  }) => {
    await start(page);
    await openImage(page, waves);
    await addLayer(page, 'layer:blur', { method, ...values });
    await keep(page, 'whole');

    await addLayer(page, 'layer:crop', {
      area: { x: 0.2, y: 0.1, width: 0.6, height: 0.8 },
    });
    const { width, height } = await output(page);
    expect([width, height]).toEqual([540, 480]);
    const cropped = await apart(
      page,
      'whole',
      { ...ASIS, e: 180, f: 60 },
      reach,
    );
    expect(cropped.seen).toBe((540 - 2 * reach) * (480 - 2 * reach));
    expect(cropped.most).toBeLessThanOrEqual(3);

    await addLayer(page, 'layer:transform', { rotate: 90, flipH: true });
    // Mirrored, then a quarter turn: across is up the photo, down is leftward.
    const turned = await apart(
      page,
      'whole',
      { a: 0, b: -1, c: -1, d: 0, e: 180 + 539, f: 60 + 479 },
      reach,
    );
    expect(turned.most).toBeLessThanOrEqual(3);
  });
}
