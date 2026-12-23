import { expect, solidPhoto, test } from '../fixtures';
import { addLayer, box, call, colorsAt, openImage, start } from './agent';

/*
 * A photo placed on another, in every way it can sit in its box, and what
 * follows when either changes. The software adapter once took minutes to
 * compile the shader that places it (a loop reading two halves on every
 * turn), and the page hung till it had: these hang again if it does.
 */

type RGB = [number, number, number];
const PHOTO: RGB = [220, 120, 60];
const BLUE: RGB = [20, 90, 220];
const MIDDLE: [number, number] = [0.5, 0.5];
const CORNER: [number, number] = [0.05, 0.05];

const WAYS: Record<string, Record<string, unknown>> = {
  whole: { fit: 'contain' },
  'filling its box': { fit: 'cover' },
  stretched: { fit: 'stretch' },
  turned: { placement: { ...box(0.3, 0.3, 0.4, 0.4), rotation: 30 } },
  'in perspective': {
    placement: {
      ...box(0.3, 0.3, 0.4, 0.4),
      corners: [
        [0, 0],
        [1, 0.1],
        [1, 1],
        [0, 0.9],
      ],
    },
  },
};

for (const [way, values] of Object.entries(WAYS)) {
  test(`another photo is placed ${way}, shrunk between two of its halves`, async ({
    page,
  }) => {
    await start(page);
    // Larger than its box, so it is read from its halves.
    await openImage(page, solidPhoto('logo.png', 700, 700, BLUE));
    const main = await openImage(
      page,
      solidPhoto('photo.png', 320, 200, PHOTO),
    );
    await addLayer(page, 'layer:image', values, null, main);
    expect(await colorsAt(page, [MIDDLE, CORNER], main)).toEqual([BLUE, PHOTO]);
  });
}

test('a photo placed on another follows what is done to it', async ({
  page,
}) => {
  await start(page);
  const logo = await openImage(page, solidPhoto('logo.png', 40, 40, BLUE));
  const main = await openImage(page, solidPhoto('photo.png', 320, 200, PHOTO));
  await addLayer(page, 'layer:image', null, null, main);
  expect(await colorsAt(page, [MIDDLE], main)).toEqual([BLUE]);
  const { stepId } = await addLayer(
    page,
    'layer:fill',
    { color: '#ffffff' },
    null,
    logo,
  );
  expect(await colorsAt(page, [MIDDLE, CORNER], main)).toEqual([
    [255, 255, 255],
    PHOTO,
  ]);
  await call(page, 'set_values', {
    photoId: logo,
    stepId,
    values: null,
    props: { 'layer.color': '#000000' },
  });
  expect(await colorsAt(page, [MIDDLE], main)).toEqual([[0, 0, 0]]);
});

test('two photos placed on each other are both made, not waited on for ever', async ({
  page,
}) => {
  await start(page);
  const a = await openImage(page, solidPhoto('a.png', 40, 40, BLUE));
  const b = await openImage(page, solidPhoto('b.png', 320, 200, PHOTO));
  await addLayer(page, 'layer:image', { photos: [a] }, null, b);
  expect(await colorsAt(page, [MIDDLE], b)).toEqual([BLUE]);
  await addLayer(page, 'layer:image', { photos: [b] }, null, a);
  // Each shows the other as it last was: which round of it is not said here.
  expect(await colorsAt(page, [CORNER], a)).toEqual([BLUE]);
  expect(await colorsAt(page, [CORNER], b)).toEqual([PHOTO]);
});
