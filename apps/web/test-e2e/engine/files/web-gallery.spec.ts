import type { Page } from '@playwright/test';

import { callTool, expect, test } from '../../fixtures';
import { decode, newCanvas, start } from '../agent';

/*
 * Lightroom's Web to a file: open photos made into a site of plain files
 * (a grid of thumbnails, a page a photo), its pictures made by Export,
 * all in one ZIP that opens as a site in a browser.
 */

type Made = {
  name: string;
  mimeType: string;
  zip: Buffer;
  photos: number;
  files: number;
};

async function gallery(
  page: Page,
  photoIds: string[],
  settings: Record<string, unknown>,
): Promise<Made> {
  const result = await callTool(
    page,
    'web_gallery',
    { photoIds, settings, save: null },
    'ask',
  );
  if (result.isError) throw new Error(`web_gallery failed: ${result.text}`);
  const [file] = result.content as unknown as { resource: { blob: string } }[];
  const about = JSON.parse(result.text) as Omit<Made, 'zip'>;
  return { ...about, zip: Buffer.from(file.resource.blob, 'base64') };
}

/** The files of a stored (uncompressed) ZIP, by name. */
function unzip(zip: Buffer): Map<string, Buffer> {
  const files = new Map<string, Buffer>();
  for (let at = 0; zip.readUInt32LE(at) === 0x04034b50; ) {
    const size = zip.readUInt32LE(at + 18);
    const nameLength = zip.readUInt16LE(at + 26);
    const extra = zip.readUInt16LE(at + 28);
    const name = zip.subarray(at + 30, at + 30 + nameLength).toString('utf8');
    const start = at + 30 + nameLength + extra;
    files.set(name, zip.subarray(start, start + size));
    at = start + size;
  }
  return files;
}

const TYPES: Record<string, string> = {
  html: 'text/html',
  css: 'text/css',
  jpg: 'image/jpeg',
};

test('makes a site of thumbnails and a page a photo, that opens and walks', async ({
  page,
}) => {
  await start(page);
  const wide = await newCanvas(page, 800, 400, '#ff0000', 'Wide');
  const tall = await newCanvas(page, 300, 600, '#0000ff', 'Tall');
  const made = await gallery(page, [wide, tall], {
    title: 'Our <trip>',
    caption: '{n}. {name}',
    thumb: 100,
    large: 400,
    columns: 3,
  });
  expect(made).toMatchObject({
    name: 'Web gallery.zip',
    mimeType: 'application/zip',
    photos: 2,
  });
  const files = unzip(made.zip);
  expect([...files.keys()].sort()).toEqual([
    'gallery.js',
    'images/001.jpg',
    'images/002.jpg',
    'index.html',
    'photos/001.html',
    'photos/002.html',
    'style.css',
    'thumbs/001.jpg',
    'thumbs/002.jpg',
  ]);
  expect(made.files).toBe(files.size);

  // Each picture by its long side, never made larger.
  const sizeOf = async (name: string) => {
    const bytes = files.get(name) ?? Buffer.alloc(0);
    return decode(
      page,
      { base64: bytes.toString('base64'), mimeType: 'image/jpeg' },
      [[0.5, 0.5]],
    );
  };
  expect(await sizeOf('images/001.jpg')).toMatchObject({
    width: 400,
    height: 200,
  });
  const tallLarge = await sizeOf('images/002.jpg');
  expect([tallLarge.width, tallLarge.height]).toEqual([200, 400]);
  expect(tallLarge.pixels[0][2]).toBeGreaterThan(200);
  expect(await sizeOf('thumbs/001.jpg')).toMatchObject({
    width: 100,
    height: 50,
  });

  // Opened as a site: the grid, then a photo's page and the next.
  await page.route('http://gallery.test/**', (route) => {
    const path = new URL(route.request().url()).pathname.slice(1);
    const body = files.get(path);
    if (!body) return route.fulfill({ status: 204 });
    return route.fulfill({
      body,
      contentType: TYPES[path.split('.').pop() ?? ''] ?? 'text/plain',
    });
  });
  await page.goto('http://gallery.test/index.html');
  await expect(page.getByRole('heading', { name: 'Our <trip>' })).toBeVisible();
  const thumbs = page.locator('.grid img');
  await expect(thumbs).toHaveCount(2);
  await expect
    .poll(() =>
      thumbs.evaluateAll((all) =>
        all.every((image) => (image as HTMLImageElement).naturalWidth > 0),
      ),
    )
    .toBe(true);
  // Three across, as asked, and cut to squares.
  const boxes = await thumbs.evaluateAll((all) =>
    all.map((image) => {
      const box = image.getBoundingClientRect();
      return { width: box.width, height: box.height, top: box.top };
    }),
  );
  expect(boxes[0].width).toBeCloseTo(boxes[0].height, 0);
  expect(boxes[1].top).toBeCloseTo(boxes[0].top, 0);

  await thumbs.first().click();
  await expect(page).toHaveURL('http://gallery.test/photos/001.html');
  await expect(page.getByText('1. Wide')).toBeVisible();
  await page.getByRole('link', { name: 'Next →' }).click();
  await expect(page).toHaveURL('http://gallery.test/photos/002.html');
  await expect(page.getByText('2. Tall')).toBeVisible();
  await expect
    .poll(() =>
      page
        .locator('main img')
        .evaluate((image) => (image as HTMLImageElement).naturalHeight),
    )
    .toBe(400);
  await page.getByRole('link', { name: 'Our <trip>' }).click();
  await expect(page).toHaveURL('http://gallery.test/index.html');
});
