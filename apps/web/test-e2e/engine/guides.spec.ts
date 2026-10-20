import { expect, test } from '../fixtures';
import {
  addLayer,
  call,
  colorsAt,
  exported,
  near,
  newCanvas,
  start,
  unzip,
} from './agent';

/*
 * Guides, the grid, units and resolution as an agent sets them (guides):
 * kept with the photo, never in its pixels; the resolution goes into the
 * exported JPEG and PNG as Photoshop's Image Size writes it.
 */

const NONE = {
  photoId: null,
  guides: null,
  layout: null,
  ids: null,
  grid: null,
  settings: null,
  perspective: null,
};

/** The pixels an inch a PNG's pHYs or a JPEG's JFIF header says. */
function density(bytes: Buffer): number | null {
  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    return bytes.toString('latin1', 6, 11) === 'JFIF\0' && bytes[13] === 1
      ? bytes.readUInt16BE(14)
      : null;
  }
  let at = 8;
  while (at + 8 <= bytes.length) {
    const length = bytes.readUInt32BE(at);
    const type = bytes.toString('latin1', at + 4, at + 8);
    if (type === 'pHYs') {
      return Math.round(bytes.readUInt32BE(at + 8) * 0.0254);
    }
    if (type === 'IDAT') return null;
    at += 12 + length;
  }
  return null;
}

test('the resolution goes into exported PNG and JPEG files', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 600, 400, '#ffffff');
  expect(density((await exported(page)).bytes)).toBe(null);
  await call(page, 'guides', {
    ...NONE,
    action: 'settings',
    settings: { ppi: 300, units: 'mm' },
  });
  const png = await exported(page);
  expect(png.mimeType).toBe('image/png');
  expect(density(png.bytes)).toBe(300);
  await addLayer(page, 'layer:encode', { format: 'image/jpeg', quality: 90 });
  const jpeg = await exported(page);
  expect(jpeg.mimeType).toBe('image/jpeg');
  expect(density(jpeg.bytes)).toBe(300);
});

test('each artboard’s file says the resolution too', async ({ page }) => {
  await start(page);
  await call(page, 'new_canvas', {
    width: 300,
    height: 200,
    background: '#ffffff',
    name: null,
    pages: 2,
    gap: 0,
  });
  await call(page, 'guides', {
    ...NONE,
    action: 'settings',
    settings: { ppi: 300 },
  });
  const zip = await exported(page);
  expect(zip.mimeType).toBe('application/zip');
  const files = unzip(zip.bytes);
  expect(files).toHaveLength(2);
  expect(files.map((file) => density(file.bytes))).toEqual([300, 300]);
});

test('guides in units, laid out, kept, and moved with the canvas', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 600, 400, '#ffffff');
  await call(page, 'guides', {
    ...NONE,
    action: 'settings',
    settings: { ppi: 254 },
  });
  const laid = await call(page, 'guides', {
    ...NONE,
    action: 'layout',
    layout: { columns: 2, gutter: '2mm', margin: '5mm' },
  });
  // 254 ppi: 5 mm is 50 px, 2 mm 20 px; two columns of 240 between.
  expect(
    (laid.layout as { guides: { axis: string; at: number }[] }).guides.map(
      ({ axis, at }) => `${axis}${Math.round(at)}`,
    ),
  ).toEqual(['x50', 'x290', 'x310', 'x550', 'y50', 'y350']);
  await call(page, 'canvas_size', {
    photoId: null,
    width: 800,
    height: 400,
    anchor: 'right',
    color: null,
    fill: null,
  });
  const photo = await call(page, 'get_photo', { photoId: null, detail: null });
  const guides = (photo.layout as { guides: { axis: string; at: number }[] })
    .guides;
  expect(guides[0]).toMatchObject({ axis: 'x', at: 250 });
  // Nothing of them in the picture: white under the guide.
  const [under] = await colorsAt(page, [[250 / 800, 0.5]]);
  expect(near(under, [255, 255, 255])).toBe(true);
});
