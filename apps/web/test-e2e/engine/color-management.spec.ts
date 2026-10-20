import { printerProfileFile } from '@photo/engine/testing';

import { callTool, expect, test } from '../fixtures';
import {
  addLayer,
  box,
  call,
  colorsAt,
  decode,
  exported,
  near,
  newCanvas,
  openImage,
  start,
  undo,
} from './agent';

/*
 * Color management as an agent drives it (color_settings): the press the
 * photo is separated for, kept with it; sample says each color's ink,
 * check how much will not print, render_photo shows the proof and the
 * gamut warning, and export's cmyk is a CMYK TIFF with the press's
 * profile, which opens again close to what it was.
 */

const SETTINGS = {
  photoId: null,
  reset: null,
  profile: null,
  cmyk: null,
  intent: null,
  blackPoint: null,
  proof: null,
};

/** A TIFF's first directory: each tag's first value, and whether a tag is there. */
function tiffTags(bytes: Buffer) {
  const at = bytes.readUInt32LE(4);
  const tags = new Map<number, number>();
  for (let k = 0; k < bytes.readUInt16LE(at); k++) {
    const entry = at + 2 + k * 12;
    const type = bytes.readUInt16LE(entry + 2);
    tags.set(
      bytes.readUInt16LE(entry),
      type === 3
        ? bytes.readUInt16LE(entry + 8)
        : bytes.readUInt32LE(entry + 8),
    );
  }
  return tags;
}

test('a photo set up for a press: ink, gamut, proof and a CMYK TIFF', async ({
  page,
}) => {
  await start(page);
  // Left: a tan the press prints; right: a blue it cannot.
  const photo = await newCanvas(page, 200, 100, '#dcbe96');
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#0000ff',
    placement: box(0.5, 0, 0.5, 1),
  });

  // Nothing set up: no gamut in check.
  expect(
    await call(page, 'check', { photoId: null }, 'ask'),
  ).not.toHaveProperty('gamut');

  const set = await call(page, 'color_settings', {
    ...SETTINGS,
    cmyk: {
      dotGain: 25,
      separation: null,
      blackGeneration: null,
      blackLimit: null,
      totalLimit: 280,
    },
  });
  expect(set.color).toMatchObject({
    cmyk: { dotGain: 25, totalLimit: 280, separation: 'gcr' },
    intent: 'relative',
    blackPoint: true,
  });

  // The ink of each color, as the Info panel says it.
  const { samples } = await call(
    page,
    'sample',
    {
      photoId: null,
      points: [
        { x: 0.25, y: 0.5 },
        { x: 0.75, y: 0.5 },
      ],
      size: null,
      region: null,
      upTo: null,
    },
    'ask',
  );
  const [tan, blue] = samples as { cmyk: number[] }[];
  expect(tan.cmyk).toHaveLength(4);
  expect(tan.cmyk[2]).toBeGreaterThan(tan.cmyk[0]);
  expect(blue.cmyk[0]).toBeGreaterThan(60);
  expect(blue.cmyk.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(281);

  // About half will not print: the blue.
  const { gamut } = (await call(page, 'check', { photoId: null }, 'ask')) as {
    gamut: { outside: number };
  };
  expect(gamut.outside).toBeGreaterThan(40);
  expect(gamut.outside).toBeLessThan(60);

  // The gamut warning grays the blue and leaves the tan.
  const looked = await callTool(
    page,
    'render_photo',
    { photoId: null, longestSide: 200, region: null, proof: 'gamut' },
    'ask',
  );
  const [image] = looked.content as unknown as {
    type: string;
    data: string;
    mimeType: string;
  }[];
  expect(image.type).toBe('image');
  const warned = await decode(
    page,
    { base64: image.data, mimeType: image.mimeType },
    [
      [0.25, 0.5],
      [0.75, 0.5],
    ],
  );
  expect(near(warned.pixels[0], [220, 190, 150], 4)).toBe(true);
  expect(near(warned.pixels[1], [128, 128, 128], 4)).toBe(true);

  // The CMYK TIFF: separated, the press's profile in it, at the press's limit.
  const file = await exported(page, { format: 'cmyk' });
  expect(file.mimeType).toBe('image/tiff');
  expect(file.name).toMatch(/-cmyk\.tif$/);
  const tags = tiffTags(file.bytes);
  expect(tags.get(262)).toBe(5);
  expect(tags.get(277)).toBe(4);
  expect(tags.has(34675)).toBe(true);

  // It opens again through its profile: the tan as it was, the blue as printed.
  const back = await openImage(page, {
    name: 'press.tif',
    mimeType: 'image/tiff',
    buffer: file.bytes,
  });
  const [tanBack, blueBack] = await colorsAt(
    page,
    [
      [0.25, 0.5],
      [0.75, 0.5],
    ],
    back,
  );
  expect(near(tanBack, [220, 190, 150], 4)).toBe(true);
  expect(blueBack[2]).toBeGreaterThan(blueBack[0] + 60);

  // Undone, the photo is as it was.
  await undo(page, photo);
  expect(
    await call(page, 'check', { photoId: photo }, 'ask'),
  ).not.toHaveProperty('gamut');
});

const base64 = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64');

test('a printer’s own profile is the press: its ink, its proof, it in the CMYK file', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 200, 100, '#dcbe96');
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#0000ff',
    placement: box(0.5, 0, 0.5, 1),
  });
  const sample = async () =>
    (
      (await call(
        page,
        'sample',
        {
          photoId: null,
          points: [{ x: 0.75, y: 0.5 }],
          size: null,
          region: null,
          upTo: null,
        },
        'ask',
      )) as { samples: { cmyk?: number[] }[] }
    ).samples[0];

  // A newspaper press: little ink.
  const newsprint = printerProfileFile({
    kind: 'cmyk',
    name: 'Newsprint',
    dotGain: 30,
    totalLimit: 240,
  });
  const set = await call(page, 'color_settings', {
    ...SETTINGS,
    profile: base64(newsprint),
  });
  expect(set.color).toMatchObject({ press: 'Newsprint' });
  const blue = await sample();
  expect((blue.cmyk ?? []).reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(241);
  const file = await exported(page, { format: 'cmyk' });
  expect(file.mimeType).toBe('image/tiff');
  expect(file.bytes.includes(Buffer.from('Newsprint'))).toBe(true);

  // A glossy inkjet paper (an RGB printer): no ink, but it proofs.
  await call(page, 'color_settings', {
    ...SETTINGS,
    profile: base64(printerProfileFile({ kind: 'rgb', name: 'Glossy paper' })),
  });
  expect(await sample()).not.toHaveProperty('cmyk');
  const { gamut } = (await call(page, 'check', { photoId: null }, 'ask')) as {
    gamut: { outside: number };
  };
  expect(gamut.outside).toBe(0);
  const looked = await callTool(
    page,
    'render_photo',
    { photoId: null, longestSide: 200, region: null, proof: 'colors' },
    'ask',
  );
  expect(looked.isError).toBeFalsy();
  const refused = await callTool(
    page,
    'export',
    { photoId: null, saveFor: 'original', format: 'cmyk' },
    'ask',
  );
  expect(refused.isError).toBe(true);
  expect(refused.text).toContain('RGB printer');
});
