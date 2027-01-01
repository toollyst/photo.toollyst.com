import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures';
import { addLayer, exported, openImage, setValues, start } from './agent';

/*
 * The picture in few colors (docs/build/items/N-25.md): a table chosen from
 * it or given, two colors, the shades between mixed; and a PNG-8 that holds
 * what shows, to the pixel.
 */

const WIDTH = 640;
const HEIGHT = 400;

/** A sky from blue to sand, a red sun and a see-through corner. */
async function open(page: Page) {
  await start(page);
  const base64 = await page.evaluate(
    async ([width, height]) => {
      const canvas = new OffscreenCanvas(width, height);
      const context = canvas.getContext('2d');
      if (!context) throw new Error('no canvas');
      const sky = context.createLinearGradient(0, 0, 0, height);
      sky.addColorStop(0, '#16408c');
      sky.addColorStop(1, '#f0d8a8');
      context.fillStyle = sky;
      context.fillRect(0, 0, width, height);
      context.fillStyle = '#d02818';
      context.beginPath();
      context.arc(480, 120, 50, 0, 7);
      context.fill();
      context.clearRect(0, 0, 80, 80);
      const blob = await canvas.convertToBlob({ type: 'image/png' });
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let text = '';
      for (let i = 0; i < bytes.length; i += 32768) {
        text += String.fromCharCode(...bytes.subarray(i, i + 32768));
      }
      return btoa(text);
    },
    [WIDTH, HEIGHT] as const,
  );
  return openImage(page, {
    name: 'sky.png',
    mimeType: 'image/png',
    buffer: Buffer.from(base64, 'base64'),
  });
}

/** Every pixel of a file, and its colors by how many have them. */
async function read(page: Page, file: Awaited<ReturnType<typeof exported>>) {
  const pixels = await page.evaluate(
    async ({ data, type }) => {
      const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
      const bitmap = await createImageBitmap(new Blob([bytes], { type }));
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      const context = canvas.getContext('2d');
      if (!context) throw new Error('no canvas');
      context.drawImage(bitmap, 0, 0);
      return [
        ...new Uint32Array(
          context.getImageData(0, 0, bitmap.width, bitmap.height).data.buffer,
        ),
      ];
    },
    { data: file.bytes.toString('base64'), type: file.mimeType },
  );
  const colors = new Map<string, number>();
  for (const value of pixels) {
    const name =
      value >>> 24
        ? `#${[value & 255, (value >> 8) & 255, (value >> 16) & 255]
            .map((v) => v.toString(16).padStart(2, '0'))
            .join('')}`
        : 'clear';
    colors.set(name, (colors.get(name) ?? 0) + 1);
  }
  return { pixels, colors };
}

test('a table of so many colors is chosen, mixed, and saved as PNG-8 as it shows', async ({
  page,
}) => {
  await open(page);
  const { stepId } = (await addLayer(page, 'layer:few-colors', {
    count: 12,
  })) as { stepId: string };
  const shown = await read(page, await exported(page));
  expect(shown.colors.get('clear')).toBe(6400);
  expect(shown.colors.size).toBeLessThanOrEqual(13);
  expect(shown.colors.size).toBeGreaterThan(10);
  // Red is one of them, though there is little of it.
  expect(
    [...shown.colors.keys()].some((color) =>
      /^#[c-e].[0-3].[0-2]./.test(color),
    ),
  ).toBe(true);

  const { stepId: output } = (await addLayer(page, 'layer:encode', {
    format: 'image/png',
    png8: true,
    colors: 256,
    dither: true,
  })) as { stepId: string };
  const file = await exported(page);
  expect(file.bytes[25]).toBe(3);
  expect((await read(page, file)).pixels).toEqual(shown.pixels);

  for (const mixing of ['spread', 'woven', 'none']) {
    await setValues(page, stepId, { mixing });
    const { colors } = await read(page, await exported(page));
    expect(colors.size, mixing).toBeLessThanOrEqual(13);
  }
  expect(output).toBeTruthy();
});

test('colors kept are in the table, one drawn as another, and my own are all there are', async ({
  page,
}) => {
  await open(page);
  const { stepId } = (await addLayer(page, 'layer:few-colors', {
    count: 6,
    mixing: 'none',
    table: [{ color: '#d02818', as: '#00ff00' }, '#16408c'],
  })) as { stepId: string };
  const kept = await read(page, await exported(page));
  expect(kept.colors.get('#00ff00')).toBeGreaterThan(7000);
  expect(kept.colors.has('#d02818')).toBe(false);
  expect(kept.colors.has('#16408c')).toBe(true);
  expect(kept.colors.size).toBeLessThanOrEqual(7);

  await setValues(page, stepId, {
    from: 'own',
    table: ['#102040', { color: '#f0e0c0', as: 'transparent' }],
  });
  const own = await read(page, await exported(page));
  expect([...own.colors.keys()].sort()).toEqual(['#102040', 'clear']);
});

test('two colors by how light it is: ink and paper, more ink as the level goes up', async ({
  page,
}) => {
  await open(page);
  const { stepId } = (await addLayer(page, 'layer:few-colors', {
    look: 'two',
    ink: '#202060',
    paper: '#fff8e0',
  })) as { stepId: string };
  const inked = async () => {
    const { colors } = await read(page, await exported(page));
    expect([...colors.keys()].sort()).toEqual(['#202060', '#fff8e0', 'clear']);
    return colors.get('#202060') ?? 0;
  };
  const before = await inked();
  await setValues(page, stepId, { level: 180 });
  expect(await inked()).toBeGreaterThan(before * 1.1);
});
