import { clippingPathOf } from '@photo/engine/testing';

import { expect, pixelPng, test } from '../../fixtures';
import {
  addLayer,
  box,
  call,
  exported,
  openImage,
  photoOf,
  start,
} from '../agent';

/* The path a layout program cuts a photo's file out by (Photoshop's Clipping Path), in the file and back. */

test('a shape cuts the files out: in a JPEG, a TIFF and a Photoshop file, and there as they are opened', async ({
  page,
}) => {
  await start(page);
  await openImage(page, {
    name: 'mug.png',
    mimeType: 'image/png',
    buffer: pixelPng(300, 200, () => [200, 120, 60]),
  });
  const { stepId } = await addLayer(page, 'layer:shape', {
    shape: 'ellipse',
    fill: '#ffffff',
    placement: box(0.2, 0.1, 0.6, 0.8),
  });
  await call(page, 'layer', {
    photoId: null,
    id: stepId,
    action: 'clip_file',
    with: null,
    name: null,
  });
  await call(page, 'layer', {
    photoId: null,
    id: stepId,
    action: 'rename',
    with: null,
    name: 'Round the mug',
  });
  const read = async (bytes: Buffer) => {
    const path = await clippingPathOf(new Blob([new Uint8Array(bytes)]));
    const points = path?.path.flatMap(({ points }) => points) ?? [];
    const [xs, ys] = [points.map(({ x }) => x), points.map(({ y }) => y)];
    return {
      name: path?.name,
      box: [
        Math.min(...xs),
        Math.min(...ys),
        Math.max(...xs),
        Math.max(...ys),
      ].map((v) => Math.round(v * 1000) / 1000),
    };
  };
  const wanted = { name: 'Round the mug', box: [0.2, 0.1, 0.8, 0.9] };
  const jpeg = await exported(page, { format: null });
  const files = [
    await exported(page, { format: 'cmyk' }),
    await exported(page, { format: 'psd' }),
    ...(jpeg.mimeType === 'image/png' ? [] : [jpeg]),
  ];
  for (const { bytes, name } of files) {
    expect(await read(bytes), name).toEqual(wanted);
  }

  // Opened again it is a path of the photo, hidden, and goes out again.
  const [tiff, psd] = files;
  for (const [file, name, type] of [
    [tiff, 'again.tif', 'image/tiff'],
    [psd, 'again.psd', 'image/vnd.adobe.photoshop'],
  ] as const) {
    await openImage(page, { name, mimeType: type, buffer: file.bytes });
    const photo = await photoOf(page);
    expect(JSON.stringify(photo.layers ?? photo)).toContain('Round the mug');
    const again = await exported(page, { format: 'cmyk' });
    expect(await read(again.bytes), name).toEqual(wanted);
  }
});
