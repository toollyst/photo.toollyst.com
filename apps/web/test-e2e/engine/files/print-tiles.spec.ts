import { callTool, expect, pixelPng, test } from '../../fixtures';
import { decode, openImage, type Point, start, unzip } from '../agent';

/* One photo across sheets, put together again (Illustrator's Print › Tile). */

const SIZE = [600, 300] as const;
/** Another color at every place of it. */
const colorAt = (x: number, y: number): [number, number, number] => [
  Math.round((x / SIZE[0]) * 255),
  Math.round((y / SIZE[1]) * 255),
  128,
];

test('sheets put together are the photo, each going on where the last left off', async ({
  page,
}) => {
  await start(page);
  await openImage(page, {
    name: 'poster.png',
    mimeType: 'image/png',
    buffer: pixelPng(...SIZE, colorAt),
  });
  const result = await callTool(
    page,
    'print_photos',
    {
      photoIds: null,
      template: null,
      save: null,
      settings: {
        page: { width: 3, height: 2, unit: 'in' },
        ppi: 100,
        margins: { top: 0.25, right: 0.25, bottom: 0.25, left: 0.25 },
        layout: 'tiles',
        tiles: { width: 6, overlap: 0.25 },
        quality: 100,
        format: 'jpeg',
      },
    },
    'ask',
  );
  expect(result.isError, result.text).toBeFalsy();
  const [file] = result.content as unknown as { resource: { blob: string } }[];
  const sheets = unzip(Buffer.from(file.resource.blob, 'base64'));
  expect(sheets).toHaveLength(9);
  // 250 × 150 pixels of it a sheet inside a 25-pixel margin, 225 and 125 on to the next.
  const places: Point[] = [
    [30, 30],
    [270, 30],
    [150, 100],
    [30, 170],
    [270, 170],
  ];
  for (const [index, { bytes }] of sheets.entries()) {
    const [column, row] = [index % 3, Math.floor(index / 3)];
    const { width, height, pixels } = await decode(
      page,
      { base64: bytes.toString('base64'), mimeType: 'image/jpeg' },
      [...places.map(([x, y]): Point => [x / 300, y / 200]), [0.02, 0.5]],
    );
    expect([width, height]).toEqual([300, 200]);
    const margin = pixels.pop() ?? [];
    expect(Math.min(...margin.slice(0, 3))).toBeGreaterThan(250);
    places.forEach(([x, y], i) => {
      const at = [column * 225 + x - 25, row * 125 + y - 25];
      const wanted =
        at[0] < SIZE[0] && at[1] < SIZE[1]
          ? colorAt(at[0], at[1])
          : [255, 255, 255];
      for (const [c, value] of wanted.entries()) {
        expect(
          Math.abs(pixels[i][c] - value),
          `sheet ${index + 1}, ${x} ${y}`,
        ).toBeLessThanOrEqual(5);
      }
    });
  }
});
