import { expect, pixelPng, test } from '../fixtures';
import {
  addLayer,
  colorsAt,
  openImage,
  output,
  setValues,
  start,
} from './agent';

/*
 * Photomerge: two overlapping shots of a scene stitched back into it. The
 * shots are cut from one picture of boxes, the second darker, so where the
 * stitch lands, and that its exposure was evened out, can be read off.
 */

const WIDTH = 600;
const HEIGHT = 300;
const SHOT = 360;
const FROM = 240;

/** The scene: gray boxes everywhere, the same every run. */
function scene(): Uint8Array {
  const out = new Uint8Array(WIDTH * HEIGHT).fill(128);
  let seed = 11;
  const next = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
  for (let k = 0; k < (WIDTH * HEIGHT) / 120; k++) {
    const w = 5 + next() * 25;
    const h = 5 + next() * 25;
    const x0 = Math.floor(next() * WIDTH);
    const y0 = Math.floor(next() * HEIGHT);
    const v = 30 + next() * 200;
    for (let y = y0; y < Math.min(HEIGHT, y0 + h); y++) {
      for (let x = x0; x < Math.min(WIDTH, x0 + w); x++) out[y * WIDTH + x] = v;
    }
  }
  return out;
}

const shot = (all: Uint8Array, from: number, gain: number, name: string) => ({
  name,
  mimeType: 'image/png',
  buffer: pixelPng(SHOT, HEIGHT, (x, y) => {
    const v = Math.min(255, Math.round(all[y * WIDTH + from + x] * gain));
    return [v, v, v];
  }),
});

test('a panorama stitches two shots back into the scene, exposure evened out', async ({
  page,
}) => {
  await start(page);
  const all = scene();
  const right = await openImage(page, shot(all, FROM, 0.85, 'right.png'));
  const left = await openImage(page, shot(all, 0, 1, 'left.png'));
  const stepId = (
    await addLayer(
      page,
      'layer:panorama',
      { photos: [right], layout: 'perspective' },
      null,
      left,
    )
  ).stepId as string;
  const { width, height } = await output(page, [], left);
  expect(Math.abs(width - WIDTH)).toBeLessThanOrEqual(2);
  expect(Math.abs(height - HEIGHT)).toBeLessThanOrEqual(2);
  // Each side sits where it was in the scene, the darker shot brought up.
  const points: [number, number][] = [
    [0.1, 0.3],
    [0.3, 0.7],
    [0.5, 0.5],
    [0.75, 0.4],
    [0.92, 0.6],
  ];
  const colors = await colorsAt(page, points, left);
  points.forEach(([x, y], k) => {
    const truth =
      all[Math.round(y * (HEIGHT - 1)) * WIDTH + Math.round(x * (WIDTH - 1))];
    expect(Math.abs(colors[k][0] - truth)).toBeLessThan(30);
  });

  // Reposition stitches the same; a cylinder bends it a little narrower.
  await setValues(page, stepId, { layout: 'reposition' }, null, left);
  expect((await output(page, [], left)).width).toBeGreaterThan(WIDTH - 4);
  await setValues(
    page,
    stepId,
    { layout: 'cylindrical', crop: true },
    null,
    left,
  );
  const wrapped = await output(page, [], left);
  expect(wrapped.width).toBeGreaterThan(WIDTH * 0.85);
  expect(wrapped.width).toBeLessThan(WIDTH + 4);
});

test('a panorama of shots that share nothing says so and leaves the photo', async ({
  page,
}) => {
  await start(page);
  const all = scene();
  const flat = {
    name: 'flat.png',
    mimeType: 'image/png',
    buffer: pixelPng(SHOT, HEIGHT, () => [90, 90, 90]),
  };
  const other = await openImage(page, flat);
  const photo = await openImage(page, shot(all, 0, 1, 'left.png'));
  await addLayer(page, 'layer:panorama', { photos: [other] }, null, photo);
  const { width } = await output(page, [], photo);
  expect(width).toBe(SHOT);
});
