import { makePng } from '@photo/test-assets';
import { expect, test } from '../../fixtures';
import {
  addLayer,
  box,
  decode,
  exported,
  newCanvas,
  openImage,
  pasteFile,
  photos,
  pngSize,
  start,
} from '../agent';

/*
 * G11, a first step (docs/high-bit-pipeline.md §4): a document past the
 * 16384 px a side a GPU texture (and today's canvas, `MAX_CANVAS`) holds is
 * made, edited, saved and opened again at its own size, never made
 * smaller. Photoshop holds 300,000 px a side (§3); this holds 20,000, the
 * least that needs the engine to compute in tiles. It fails until the GPU
 * engine does (P2's tiles, P7), and is marked so; then the mark comes off,
 * and the full G11 (300,000 px, every limit of the list) follows it.
 */

const WIDE = { width: 20_000, height: 600 };

test('a document past 16384 px a side is made, edited, saved and opened again at its size (G11)', async ({
  page,
}) => {
  test.fail(
    true,
    'The engine holds 16384 px a side until it computes in tiles (P2, P7).',
  );
  test.slow();
  await start(page);
  const photoId = await newCanvas(page, WIDE.width, WIDE.height, '#204060');
  // An orange bar at the far end, past what one texture holds, lit up.
  await addLayer(
    page,
    'layer:shape',
    { fill: '#c06010', placement: box(0.9, 0.2, 0.08, 0.6) },
    null,
    photoId,
  );
  await addLayer(page, 'layer:exposure', { exposure: 0.5 }, null, photoId);
  expect(await photos(page)).toContainEqual(
    expect.objectContaining({ photoId, ...WIDE }),
  );

  const file = await exported(page, { photoId });
  expect(pngSize(file.bytes)).toEqual(WIDE);
  const {
    pixels: [bar, ground],
  } = await decode(page, file, [
    [0.94, 0.5],
    [0.5, 0.5],
  ]);
  // The bar, brighter than it was drawn; the ground away from it, too.
  expect(bar[0]).toBeGreaterThan(0xc0);
  expect(bar[2]).toBeLessThan(0x40);
  expect(ground[2]).toBeGreaterThan(0x60);

  // Saved as a project and opened again, at its size.
  const project = await exported(page, { photoId, format: 'project' });
  const reopened = await pasteFile(page, {
    name: 'wide.toollyst',
    mimeType: '',
    buffer: project.bytes,
  });
  expect(await photos(page)).toContainEqual(
    expect.objectContaining({ photoId: reopened, ...WIDE }),
  );

  // A file past it opens at its own size.
  const opened = await openImage(page, {
    name: 'wide.png',
    mimeType: 'image/png',
    buffer: makePng(WIDE.width, 300),
  });
  expect(await photos(page)).toContainEqual(
    expect.objectContaining({
      photoId: opened,
      width: WIDE.width,
      height: 300,
    }),
  );
});
