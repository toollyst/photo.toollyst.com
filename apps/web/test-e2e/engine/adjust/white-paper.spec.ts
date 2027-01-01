import { expect, test } from '../../fixtures';
import {
  ALONG,
  apart,
  lensLeaves,
  paper,
  taken,
  wall,
} from '../../photo/lens/white-paper';
import {
  addLayer,
  call,
  colorsAt,
  openImage,
  standInLibRaw,
  start,
} from '../agent';

/*
 * Lightroom's Flat-Field Correction by an agent: a photo evened by one of
 * white paper, its light and its color (docs/build/items/N-30.md).
 */

const ask = (
  photoId: string,
  lens: Record<string, unknown> | null,
  to: string[] | null = null,
) => ({ photoId, to, only: null, action: 'white_paper', lens });

test('evens light and color to the corners, or the color alone', async ({
  page,
}) => {
  await start(page);
  const by = await openImage(page, paper());
  const id = await openImage(page, wall());
  expect(apart(await colorsAt(page, ALONG, id))).toBeGreaterThan(0.5);
  await call(page, 'copy_to_all_photos', ask(id, { paper: by }));
  // Two levels of 255 at this gray, each way, are 2 %.
  expect(apart(await colorsAt(page, ALONG, id))).toBeLessThan(0.025);

  await call(page, 'copy_to_all_photos', ask(id, { paper: by, light: 0 }));
  const colors = await colorsAt(page, ALONG, id);
  for (const [r, g, b] of colors) {
    expect(Math.abs(r - g)).toBeLessThanOrEqual(2);
    expect(Math.abs(b - g)).toBeLessThanOrEqual(2);
  }
  expect(apart(colors)).toBeGreaterThan(0.5);

  await call(page, 'copy_to_all_photos', ask(id, null));
  expect(apart(await colorsAt(page, ALONG, id))).toBeGreaterThan(0.5);
});

test('says why a photo with something in it evens nothing, and one of another shape', async ({
  page,
}) => {
  await start(page);
  const id = await openImage(page, wall());
  const scene = await openImage(
    page,
    taken('scene.png', (x, y) =>
      (Math.floor(x * 9) + Math.floor(y * 6)) % 2 ? 0.5 : 0.1,
    ),
  );
  const square = await openImage(
    page,
    taken('square.png', () => 0.6, [400, 400]),
  );
  const why = async (by: string) =>
    (await call(page, 'copy_to_all_photos', ask(id, { paper: by }))).photos;
  expect(await why(scene)).toMatchObject([
    { skipped: expect.stringContaining('something in that photo') },
  ]);
  expect(await why(square)).toMatchObject([
    { skipped: expect.stringContaining('another shape') },
  ]);
});

test('a RAW is evened in the light its highlights had', async ({ page }) => {
  const [width, height] = [90, 60];
  const camera = (light: number) =>
    Array.from({ length: width * height }, (_, i) => {
      const at = [(i % width) + 0.5, Math.floor(i / width) + 0.5];
      return lensLeaves(at[0] / width, at[1] / height).map((c) =>
        Math.min(65535, Math.round(65535 * light * c)),
      );
    }).flat();
  await start(page);
  await standInLibRaw(page, width, height, camera(0.5));
  const raw = (name: string) => ({
    name,
    mimeType: 'image/x-raw',
    buffer: Buffer.from(name),
  });
  const by = await openImage(page, raw('paper.arw'));
  await standInLibRaw(page, width, height, camera(0.9));
  const id = await openImage(page, raw('wall.arw'));
  expect(apart(await colorsAt(page, ALONG, id))).toBeGreaterThan(0.3);
  const done = await call(page, 'copy_to_all_photos', ask(id, { paper: by }));
  expect(done.photos).toMatchObject([{ changed: true }]);
  expect(apart(await colorsAt(page, ALONG, id))).toBeLessThan(0.025);
  // Rolled off from far lower by Camera RAW, and even all the same.
  const { stepId } = await addLayer(page, 'layer:raw', { highlights: -100 });
  expect(stepId).toBeTruthy();
  expect(apart(await colorsAt(page, ALONG, id))).toBeLessThan(0.025);
});
