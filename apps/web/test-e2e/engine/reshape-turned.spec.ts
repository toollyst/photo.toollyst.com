import { expect, pixelPng, test } from '../fixtures';
import {
  addLayer,
  call,
  colorsAt,
  openImage,
  type Point,
  setValues,
  start,
} from './agent';

/*
 * What moved the photo goes on moving the same of it when the photo is
 * turned or mirrored after (docs/build/items/S-31.md). The photo's color says
 * where on it a place is from.
 */

const [WIDTH, HEIGHT] = [600, 400];
const where = (x: number, y: number): [number, number, number] => [
  (255 * x) / WIDTH,
  (255 * y) / HEIGHT,
  120,
];

const stroke = (points: number[], more: Record<string, unknown> = {}) => ({
  points,
  size: 40,
  erase: false,
  color: null,
  soft: null,
  ...more,
});
const quad = (points: number[]) => stroke(points, { size: 1 });

const BENT: Record<string, Record<string, unknown>> = {
  'layer:liquify': {
    strokes: [
      stroke([0.3, 0.4, 0.42, 0.45], { mode: 'push', strength: 100 }),
      stroke([0.6, 0.6, 0.6, 0.6, 0.6, 0.6], { mode: 'twirl', strength: 80 }),
      stroke([0.7, 0.3, 0.7, 0.45], { mode: 'push-left', strength: 90 }),
    ],
  },
  'layer:puppet': {
    pins: [
      stroke([0.2, 0.2], { size: 1 }),
      stroke([0.8, 0.8], { size: 1 }),
      stroke([0.5, 0.5, 0.6, 0.45, 0.6, 0.5, 0.66, 0.55], { size: 1 }),
    ],
    mode: 'rigid',
  },
  'layer:perspective-warp': {
    planes: [
      quad([0.2, 0.2, 0.5, 0.2, 0.5, 0.8, 0.2, 0.8]),
      quad([0.5, 0.2, 0.8, 0.25, 0.8, 0.75, 0.5, 0.8]),
    ],
    warped: [
      quad([0.2, 0.2, 0.45, 0.12, 0.5, 0.8, 0.2, 0.8]),
      quad([0.45, 0.12, 0.8, 0.25, 0.8, 0.75, 0.5, 0.8]),
    ],
  },
};

const PLACES: Point[] = [0.25, 0.35, 0.42, 0.5, 0.56, 0.62, 0.7].flatMap((x) =>
  [0.3, 0.38, 0.45, 0.52, 0.6, 0.7].map((y): Point => [x, y]),
);

/** The middle of the pixel a place is on: the same one once it is turned. */
const middle = ([x, y]: Point): Point => [
  (Math.floor(x * WIDTH) + 0.5) / WIDTH,
  (Math.floor(y * HEIGHT) + 0.5) / HEIGHT,
];

for (const [toolId, values] of Object.entries(BENT)) {
  test(`${toolId} moves the same of a photo turned, and mirrored`, async ({
    page,
  }) => {
    await start(page);
    await openImage(page, {
      name: 'where.png',
      mimeType: 'image/png',
      buffer: pixelPng(WIDTH, HEIGHT, where),
    });
    await addLayer(page, toolId, values);
    await call(page, 'select', { photoId: null, id: 'source', same: null });
    const places = PLACES.map(middle);
    const before = await colorsAt(page, places);
    const moved = before.filter(
      ([r, g], i) =>
        Math.hypot(r - 255 * places[i][0], g - 255 * places[i][1]) > 8,
    );
    expect(moved.length).toBeGreaterThan(4);
    const same = async (to: (at: Point) => Point, how: string) => {
      const now = await colorsAt(page, places.map(to));
      for (const [i, [r, g]] of now.entries()) {
        const off = Math.hypot(r - before[i][0], g - before[i][1]);
        expect(off, `${how}, at ${places[i]}`).toBeLessThan(4);
      }
    };
    const { stepId } = await addLayer(page, 'layer:transform', { rotate: 90 });
    await same(([x, y]) => [1 - y, x], 'turned');
    await setValues(page, String(stepId), { rotate: 0, flipH: true });
    await same(([x, y]) => [1 - x, y], 'mirrored');
  });
}
