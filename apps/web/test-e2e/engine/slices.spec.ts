import { expect, test } from '../fixtures';
import {
  addLayer,
  box,
  call,
  decode,
  exported,
  near,
  newCanvas,
  photoOf,
  start,
} from './agent';

/*
 * Photoshop's slices and Trim, Illustrator's Asset Export, as an agent
 * uses them (slices, export's "slices"): a box cut from the finished
 * picture, a layer's box from it, and the layer alone on clear, each at
 * 1x and 2x.
 */

const NONE = {
  photoId: null,
  id: null,
  name: null,
  box: null,
  of: null,
  alone: null,
  ids: null,
  scales: null,
};

/** The files of a stored (uncompressed) ZIP, in order. */
function unzip(zip: Buffer): { name: string; bytes: Buffer }[] {
  const files: { name: string; bytes: Buffer }[] = [];
  for (let at = 0; zip.readUInt32LE(at) === 0x04034b50; ) {
    const size = zip.readUInt32LE(at + 18);
    const nameLength = zip.readUInt16LE(at + 26);
    const extra = zip.readUInt16LE(at + 28);
    const name = zip.subarray(at + 30, at + 30 + nameLength).toString('utf8');
    const start = at + 30 + nameLength + extra;
    files.push({ name, bytes: zip.subarray(start, start + size) });
    at = start + size;
  }
  return files;
}

const RED = [255, 0, 0, 255];
const WHITE = [255, 255, 255, 255];

test('slices and an asset, each at 1x and 2x', async ({ page }) => {
  await start(page);
  await newCanvas(page, 200, 100, '#ffffff');
  // A red disc, 50 px across, on the right half.
  const disc = await addLayer(page, 'layer:shape', {
    shape: 'ellipse',
    fill: '#ff0000',
    placement: box(0.5, 0.25, 0.25, 0.5),
  });
  for (const slice of [
    { name: 'Left', box: { x: 0, y: 0, width: 100, height: 100 } },
    { name: 'Badge', of: disc.layerId },
    { name: 'Logo', of: disc.layerId, alone: true },
  ]) {
    await call(page, 'slices', { ...NONE, ...slice, action: 'add' });
  }
  await call(page, 'slices', {
    ...NONE,
    action: 'scales',
    scales: [
      { scale: 1, suffix: '', format: 'png' },
      { scale: 2, suffix: '@2x', format: 'png' },
    ],
  });

  const zip = await exported(page, { format: 'slices' });
  expect(zip.mimeType).toBe('application/zip');
  const files = unzip(zip.bytes);
  expect(files.map((file) => file.name)).toEqual([
    'Left.png',
    'Badge.png',
    'Logo.png',
    'Left@2x.png',
    'Badge@2x.png',
    'Logo@2x.png',
  ]);
  // The middle, and a corner of the disc's box (outside the disc).
  const points: [number, number][] = [
    [0.5, 0.5],
    [0.03, 0.03],
  ];
  const [left, badge, logo, left2, badge2, logo2] = await Promise.all(
    files.map((file) =>
      decode(
        page,
        { base64: file.bytes.toString('base64'), mimeType: 'image/png' },
        points,
      ),
    ),
  );
  expect([left.width, left.height]).toEqual([100, 100]);
  expect([left2.width, left2.height]).toEqual([200, 200]);
  expect(near(left.pixels[0], WHITE)).toBe(true);
  for (const [one, two] of [
    [badge, badge2],
    [logo, logo2],
  ]) {
    expect(Math.abs(one.width - 50)).toBeLessThanOrEqual(2);
    expect(Math.abs(two.width - 100)).toBeLessThanOrEqual(3);
    expect(near(one.pixels[0], RED)).toBe(true);
    expect(near(two.pixels[0], RED)).toBe(true);
  }
  // Cut from the finished picture: white round the disc. Alone: clear.
  expect(near(badge.pixels[1], WHITE)).toBe(true);
  expect(logo.pixels[1][3]).toBe(0);
  expect(logo2.pixels[1][3]).toBe(0);

  // From the guides, a cell each; the layer's slices stay.
  await call(page, 'guides', {
    photoId: null,
    guides: [{ axis: 'x', at: 50 }],
    layout: null,
    ids: null,
    grid: null,
    settings: null,
    perspective: null,
    action: 'add',
  });
  const cut = await call(page, 'slices', { ...NONE, action: 'from_guides' });
  expect(cut.count).toBe(2);
  const read = await photoOf(page);
  expect(
    (read.layout as { slices: { name: string }[] }).slices.map((s) => s.name),
  ).toEqual(['Badge', 'Logo', 'Slice 1', 'Slice 2']);
});

test('an asset is its 1x box scaled at every size, though its edge falls between pixels', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 200, 100, '#ffffff');
  // A 64 px tile at x = 101: at 0.5x its edges fall on half pixels.
  const tile = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff0000',
    placement: box(101 / 200, 18 / 100, 64 / 200, 64 / 100),
  });
  await call(page, 'slices', {
    ...NONE,
    action: 'add',
    name: 'Icon',
    of: tile.layerId,
    alone: true,
  });
  await call(page, 'slices', {
    ...NONE,
    action: 'scales',
    scales: [0.5, 1, 2].map((scale) => ({
      scale,
      suffix: `-${64 * scale}`,
      format: 'png',
    })),
  });
  const files = unzip((await exported(page, { format: 'slices' })).bytes);
  const sizes = await Promise.all(
    files.map(async (file) => {
      const { width, height } = await decode(
        page,
        { base64: file.bytes.toString('base64'), mimeType: 'image/png' },
        [],
      );
      return [file.name, width, height];
    }),
  );
  expect(sizes).toEqual([
    ['Icon-32.png', 32, 32],
    ['Icon-64.png', 64, 64],
    ['Icon-128.png', 128, 128],
  ]);
});

test('Trim cuts the clear edges away', async ({ page }) => {
  await start(page);
  // A 100 × 80 picture, clear but for a red square from (20, 10) to (60, 50).
  const data = await page.evaluate(async () => {
    const canvas = new OffscreenCanvas(100, 80);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('no canvas');
    context.fillStyle = '#ff0000';
    context.fillRect(20, 10, 40, 40);
    const blob = await canvas.convertToBlob({ type: 'image/png' });
    const bytes = new Uint8Array(await blob.arrayBuffer());
    return btoa(String.fromCharCode(...bytes));
  });
  await call(page, 'open_image', {
    name: 'square.png',
    mimeType: 'image/png',
    data,
    photoId: null,
  });
  await addLayer(page, 'layer:trim', { left: false });
  const file = await exported(page);
  const picture = await decode(page, file, [
    [0.1, 0.5],
    [0.9, 0.5],
  ]);
  expect([picture.width, picture.height]).toEqual([60, 40]);
  expect(picture.pixels[0][3]).toBe(0);
  expect(near(picture.pixels[1], RED)).toBe(true);
});
