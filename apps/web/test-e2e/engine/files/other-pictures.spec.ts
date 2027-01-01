import type { Page } from '@playwright/test';

import { dragFiles, expect, openWithPicker, test, ui } from '../../fixtures';
import { call, start } from '../agent';

/*
 * Picture files few programs write: BMP, Targa and DICOM are read here by
 * themselves; JPEG XL and JPEG 2000 by decoders from the CDN, which are
 * what they are pinned to or aren't run (docs/build/items/N-27.md).
 */

/** Red, green, blue and white, from the top left along the rows. */
const COLORS = [
  [255, 0, 0],
  [0, 255, 0],
  [0, 0, 255],
  [255, 255, 255],
];
const SIDE = 8;

/** The colors as a picture of blocks, blue first, `up` from its lowest row. */
function blocks(up: boolean): number[] {
  const out: number[] = [];
  for (let row = 0; row < SIDE; row++) {
    const y = up ? SIDE - 1 - row : row;
    for (let x = 0; x < SIDE; x++) {
      const at = (y < SIDE / 2 ? 0 : 2) + (x < SIDE / 2 ? 0 : 1);
      out.push(...COLORS[at].toReversed());
    }
  }
  return out;
}

const u16 = (n: number) => [n & 255, n >> 8];
const u32 = (n: number) => [...u16(n & 0xffff), ...u16(n >>> 16)];

const bmp = () =>
  Buffer.from([
    ...[0x42, 0x4d, ...u32(54 + SIDE * SIDE * 3), 0, 0, 0, 0, ...u32(54)],
    ...[...u32(40), ...u32(SIDE), ...u32(SIDE), ...u16(1), ...u16(24)],
    ...new Array(24).fill(0),
    ...blocks(true),
  ]);

const tga = () =>
  Buffer.from([
    ...[0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    ...[...u16(SIDE), ...u16(SIDE), 24, 0],
    ...blocks(true),
  ]);

function dicom() {
  const text = (value: string) => [...Buffer.from(value)];
  const element = (
    group: number,
    at: number,
    kind: string,
    bytes: number[],
  ) => [
    ...u16(group),
    ...u16(at),
    ...text(kind),
    ...(kind === 'OB' ? [0, 0, ...u32(bytes.length)] : u16(bytes.length)),
    ...bytes,
  ];
  const red = blocks(false).flatMap((_, i, all) =>
    i % 3 ? [] : [all[i + 2], all[i + 1], all[i]],
  );
  return Buffer.from([
    ...new Array(128).fill(0),
    ...text('DICM'),
    ...element(2, 0x10, 'UI', text('1.2.840.10008.1.2.1 ')),
    ...element(0x28, 2, 'US', u16(3)),
    ...element(0x28, 4, 'CS', text('RGB ')),
    ...element(0x28, 0x10, 'US', u16(SIDE)),
    ...element(0x28, 0x11, 'US', u16(SIDE)),
    ...element(0x28, 0x100, 'US', u16(8)),
    ...element(0x28, 0x101, 'US', u16(8)),
    ...element(0x7fe0, 0x10, 'OB', red),
  ]);
}

const colors = async (page: Page) => {
  const { photos } = (await call(page, 'list_photos')) as {
    photos: { photoId: string }[];
  };
  if (!photos.length) return [];
  const data = (await call(page, 'sample', {
    photoId: photos.at(-1)?.photoId,
    points: [
      { x: 0.25, y: 0.25 },
      { x: 0.75, y: 0.25 },
      { x: 0.25, y: 0.75 },
      { x: 0.75, y: 0.75 },
    ],
    size: 1,
    region: null,
    upTo: null,
  })) as { samples: { rgb: number[] }[] };
  return data.samples.map(({ rgb }) => rgb);
};

for (const [name, mimeType, make] of [
  ['blocks.bmp', 'image/bmp', bmp],
  // Systems seldom know these: their names say.
  ['blocks.tga', '', tga],
  ['blocks.dcm', '', dicom],
] as const) {
  test(`${name} opens as it is`, async ({ page }) => {
    await start(page);
    await openWithPicker(page, [{ name, mimeType, buffer: make() }]);
    await expect.poll(() => colors(page)).toEqual(COLORS);
  });
}

test('a decoder that isn’t the one it is pinned to isn’t run, and it says so', async ({
  page,
}) => {
  let isAsked = false;
  await page
    .context()
    .route('https://cdn.jsdelivr.net/npm/jxl-oxide-wasm@*/**', (route) => {
      isAsked = true;
      return route.fulfill({
        contentType: 'text/javascript',
        body: 'export default () => { throw new Error("ran"); }; export const JxlImage = null;',
      });
    });
  await start(page);
  await openWithPicker(page, [
    { name: 'blocks.bmp', mimeType: 'image/bmp', buffer: bmp() },
  ]);
  await dragFiles(
    ui(page).stage,
    [
      {
        name: 'scan.jxl',
        mimeType: 'image/jxl',
        buffer: Buffer.from([0xff, 0x0a, 0, 0]),
      },
    ],
    'drop',
    { opens: 0 },
  );
  await expect(page.getByText(/scan\.jxl/).first()).toBeVisible();
  expect(isAsked).toBe(true);
  // What was open goes on.
  await expect.poll(() => colors(page)).toEqual(COLORS);
});
