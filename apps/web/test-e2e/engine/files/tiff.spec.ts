import { expect, test } from '../../fixtures';
import {
  addLayer,
  box,
  colorsAt,
  exported,
  newCanvas,
  openImage,
  output,
  start,
} from '../agent';

/*
 * TIFF in and out, as Photoshop and Lightroom hand pictures over: a file
 * written by hand (uncompressed, big-endian) opens with its pixels; a
 * photo exported as TIFF (LZW) opens again the same.
 */

/** An uncompressed big-endian RGB TIFF: left half red, right half blue. */
function handTiff(width: number, height: number) {
  const pixels = new Uint8Array(width * height * 3);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      pixels.set(
        x < width / 2 ? [255, 0, 0] : [0, 0, 255],
        (y * width + x) * 3,
      );
    }
  }
  const entries: [number, number, number][] = [
    [256, 4, width],
    [257, 4, height],
    [258, 3, 8],
    [259, 3, 1],
    [262, 3, 2],
    [273, 4, 8],
    [277, 3, 3],
    [278, 4, height],
    [279, 4, pixels.length],
  ];
  const directory = 8 + pixels.length + (pixels.length & 1);
  const out = Buffer.alloc(directory + 2 + entries.length * 12 + 4);
  out.write('MM', 0, 'latin1');
  out.writeUInt16BE(42, 2);
  out.writeUInt32BE(directory, 4);
  out.set(pixels, 8);
  out.writeUInt16BE(entries.length, directory);
  entries.forEach(([tag, type, value], k) => {
    const at = directory + 2 + k * 12;
    out.writeUInt16BE(tag, at);
    out.writeUInt16BE(type, at + 2);
    out.writeUInt32BE(1, at + 4);
    if (type === 3) out.writeUInt16BE(value, at + 8);
    else out.writeUInt32BE(value, at + 8);
  });
  return out;
}

test('a TIFF opens with its pixels, and a photo saves as TIFF and opens again', async ({
  page,
}) => {
  await start(page);
  const opened = await openImage(page, {
    name: 'scan.tif',
    mimeType: 'image/tiff',
    buffer: handTiff(120, 80),
  });
  const [left, right] = await colorsAt(
    page,
    [
      [0.25, 0.5],
      [0.75, 0.5],
    ],
    opened,
  );
  expect(left).toEqual([255, 0, 0]);
  expect(right).toEqual([0, 0, 255]);

  const photo = await newCanvas(page, 200, 100, '#ffffff');
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#20a040',
    placement: box(0, 0, 0.5, 1),
  });
  await addLayer(page, 'layer:encode', { format: 'image/tiff' });
  const file = await exported(page, { photoId: photo });
  expect(file.mimeType).toBe('image/tiff');
  expect(file.bytes.subarray(0, 4)).toEqual(Buffer.from([0x49, 0x49, 42, 0]));
  const back = await openImage(page, {
    name: 'back.tif',
    mimeType: 'image/tiff',
    buffer: file.bytes,
  });
  const { width, height } = await output(page, [], back);
  expect([width, height]).toEqual([200, 100]);
  const [green, white] = await colorsAt(
    page,
    [
      [0.25, 0.5],
      [0.75, 0.5],
    ],
    back,
  );
  expect(green).toEqual([32, 160, 64]);
  expect(white).toEqual([255, 255, 255]);
});
