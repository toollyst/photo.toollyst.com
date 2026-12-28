import { expect, makePng, stubFaceModel, test } from '../fixtures';
import { call, colorsAt, near, photoOf, start, textOf } from './agent';

/*
 * Faces (docs/local-models.md): the face model on the device finds the
 * faces, and a face layer reshapes one. The model is a stand-in
 * (`stubFaceModel`), kept on the device so nothing downloads; the pixels of
 * the exported file are checked.
 */

const WHITE = [255, 255, 255];

test('finds the faces and slims one, under the layers, from the model kept on the device', async ({
  page,
}) => {
  const { downloads } = await stubFaceModel(page, [
    { x: 0.5, y: 0.5, size: 0.3 },
    { x: 0.15, y: 0.2, size: 0.1 },
  ]);
  await start(page);
  // A diagonal white stripe on orange crosses the big face's jaw.
  await call(page, 'open_image', {
    name: 'portrait.png',
    mimeType: 'image/png',
    data: makePng(400, 400).toString('base64'),
    photoId: null,
  });

  const scene = await call(page, 'get_scene', { photoId: null });
  expect(scene.faces).toEqual([
    expect.objectContaining({
      face: 1,
      box: expect.objectContaining({ x: 0.1 }),
    }),
    expect.objectContaining({
      face: 2,
      box: expect.objectContaining({ x: 0.35 }),
    }),
  ]);

  const spots: [number, number][] = [
    [0.66, 0.62],
    [0.05, 0.95],
  ];
  const before = await colorsAt(page, spots);
  expect(near(before[0], WHITE, 40)).toBe(true);

  const made = await call(page, 'reshape_face', {
    photoId: null,
    face: 2,
    // The picture round it with it: what stays behind is apart.spec's.
    set: { width: -100, jawline: -100, background: false },
  });
  expect(made).toMatchObject({ changed: true, proposed: false });
  expect(textOf(await photoOf(page))).toContain('layer:face');
  const after = await colorsAt(page, spots);
  // The jaw came in, so the stripe there moved toward the middle...
  expect(near(after[0], WHITE, 40)).toBe(false);
  // ...and away from the face nothing moved.
  expect(after[1]).toEqual(before[1]);
  expect(downloads.count).toBe(0);
});
