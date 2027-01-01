import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { addLayer, call, decode, exported, start } from '../engine/agent';
import { expect, expectNoHorizontalOverflow, settle, test } from '../fixtures';

/*
 * A photo's color corrections as a .cube file and a LUT of the person's:
 * put on the photo in their place, it makes the same colors, and what
 * can't be in one is told (docs/build/items/N-23.md).
 */

/** 4096 colors all over, no two alike. */
const COLORS = 64;
const colorOf = (i: number) => [
  (i * 97 + 13) % 256,
  (i * 193 + 71) % 256,
  (Math.floor(i / 16) * 61 + i * 7) % 256,
];

/** A picture of them, a pixel each, opened by dropping its file. */
async function openColors(page: Page) {
  const data = await page.evaluate(
    async ({ side, colors }) => {
      const canvas = new OffscreenCanvas(side, side);
      const context = canvas.getContext('2d');
      const image = new ImageData(side, side);
      colors.forEach((color, i) => {
        image.data.set([...color, 255], i * 4);
      });
      context?.putImageData(image, 0, 0);
      const blob = await canvas.convertToBlob({ type: 'image/png' });
      const bytes = new Uint8Array(await blob.arrayBuffer());
      return btoa(String.fromCharCode(...bytes));
    },
    {
      side: COLORS,
      colors: Array.from({ length: COLORS ** 2 }, (_, i) => colorOf(i)),
    },
  );
  await call(page, 'open_image', {
    name: 'Colors.png',
    mimeType: 'image/png',
    data,
    photoId: null,
  });
}

const POINTS = Array.from({ length: COLORS ** 2 }, (_, i): [number, number] => [
  ((i % COLORS) + 0.5) / COLORS,
  (Math.floor(i / COLORS) + 0.5) / COLORS,
]);
const colors = async (page: Page) =>
  (await decode(page, await exported(page), POINTS)).pixels;

/** CIE Lab (D65) of sRGB, 0–255. */
function lab(rgb: number[]) {
  const [r, g, b] = rgb
    .slice(0, 3)
    .map((v) => v / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  const f = (v: number) => (v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116);
  const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047);
  const y = f(0.2126 * r + 0.7152 * g + 0.0722 * b);
  const z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

/** How far apart two colors look: CIEDE2000. */
function deltaE(one: number[], two: number[]) {
  const [l1, a1, b1] = lab(one);
  const [l2, a2, b2] = lab(two);
  const rad = Math.PI / 180;
  const mean = (Math.hypot(a1, b1) + Math.hypot(a2, b2)) / 2;
  const g = 0.5 * (1 - Math.sqrt(mean ** 7 / (mean ** 7 + 25 ** 7)));
  const [p1, p2] = [a1 * (1 + g), a2 * (1 + g)];
  const [c1, c2] = [Math.hypot(p1, b1), Math.hypot(p2, b2)];
  const hue = (a: number, b: number) =>
    a || b ? (Math.atan2(b, a) / rad + 360) % 360 : 0;
  const [h1, h2] = [hue(p1, b1), hue(p2, b2)];
  let dh = c1 * c2 ? h2 - h1 : 0;
  if (dh > 180) dh -= 360;
  if (dh < -180) dh += 360;
  const dH = 2 * Math.sqrt(c1 * c2) * Math.sin((dh / 2) * rad);
  const l = (l1 + l2) / 2;
  const c = (c1 + c2) / 2;
  let h = h1 + h2;
  if (c1 * c2) {
    if (Math.abs(h1 - h2) > 180) h += h < 360 ? 360 : -360;
    h /= 2;
  }
  const t =
    1 -
    0.17 * Math.cos((h - 30) * rad) +
    0.24 * Math.cos(2 * h * rad) +
    0.32 * Math.cos((3 * h + 6) * rad) -
    0.2 * Math.cos((4 * h - 63) * rad);
  const sl = 1 + (0.015 * (l - 50) ** 2) / Math.sqrt(20 + (l - 50) ** 2);
  const sc = 1 + 0.045 * c;
  const sh = 1 + 0.015 * c * t;
  const turn =
    -Math.sin(60 * Math.exp(-(((h - 275) / 25) ** 2)) * rad) *
    2 *
    Math.sqrt(c ** 7 / (c ** 7 + 25 ** 7));
  const [x, y, z] = [(l2 - l1) / sl, (c2 - c1) / sc, dH / sh];
  return Math.sqrt(x * x + y * y + z * z + turn * y * z);
}

const run = async (page: Page, name: string) => {
  await page.keyboard.press('ControlOrMeta+k');
  await page.keyboard.type(name);
  await page.keyboard.press('Enter');
};

const COMMAND = 'This photo’s colors as a LUT';

const LOOKS = {
  'light and color': [
    [
      'layer:adjust',
      { exposure: 15, contrast: 25, temperature: 20, saturation: 20 },
    ],
  ],
  'a film look': [
    ['layer:adjust', { contrast: 15, vibrance: 30 }],
    ['layer:curve', { highlights: -15, shadows: 20 }],
    ['layer:hue', { shift: 12 }],
    ['layer:photo-filter', {}],
  ],
  'black and white, half shown': [['layer:black-white', { opacity: 50 }]],
} as const;

for (const [look, layers] of Object.entries(LOOKS)) {
  test(`${look}: the .cube saved makes the same colors`, async ({ page }) => {
    await start(page);
    await openColors(page);
    for (const [toolId, values] of layers) {
      await addLayer(page, toolId, values);
    }
    const corrected = await colors(page);
    await settle(page);
    await run(page, COMMAND);
    const dialog = page.getByRole('dialog', { name: 'Colors as a LUT' });
    await dialog.getByLabel('Name').fill('My look');
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      dialog.getByRole('button', { name: 'Save a .cube file' }).click(),
    ]);
    expect(download.suggestedFilename()).toBe('My look.cube');
    await expect(dialog).toBeHidden({ timeout: 20_000 });
    const cube = await readFile(await download.path(), 'utf8');
    expect(cube).toContain('LUT_3D_SIZE 33');

    await openColors(page);
    await addLayer(page, 'layer:lut', { lut: { name: 'My look', cube } });
    const through = await colors(page);
    const apart = through
      .map((color, i) => deltaE(color, corrected[i]))
      .sort((a, b) => a - b);
    expect(apart[Math.ceil(apart.length * 0.99) - 1]).toBeLessThan(1);
  });
}

test('it is kept among the LUTs, and says what can’t be in it', async ({
  page,
}) => {
  await start(page);
  await openColors(page);
  await addLayer(page, 'layer:adjust', { contrast: 30 });
  await addLayer(page, 'layer:grain');
  await addLayer(page, 'layer:exposure', { exposure: 1, mask: 'linear' });
  await settle(page);
  await run(page, COMMAND);
  const dialog = page.getByRole('dialog', { name: 'Colors as a LUT' });
  await expect(dialog.getByRole('listitem')).toHaveText([
    /Grain/,
    /\(its mask\)/,
  ]);
  await dialog.getByRole('button', { name: '64' }).click();
  await dialog.getByLabel('Name').fill('High contrast');
  await expectNoHorizontalOverflow(page);
  await dialog.getByRole('button', { name: 'Keep in my LUTs' }).click();
  await expect(page.getByText('1 LUT added')).toBeVisible({ timeout: 20_000 });
  const { folders } = await call(page, 'luts', {
    photoId: null,
    action: 'list',
    find: null,
    name: null,
    folder: null,
  });
  expect(JSON.stringify(folders)).toContain('High contrast');
});

test('a photo with no such correction says so', async ({ page }) => {
  await start(page);
  await openColors(page);
  await settle(page);
  await run(page, COMMAND);
  const dialog = page.getByRole('dialog', { name: 'Colors as a LUT' });
  await expect(
    dialog.getByText('This photo has no color correction a LUT can hold.'),
  ).toBeVisible();
  await expect(
    dialog.getByRole('button', { name: 'Keep in my LUTs' }),
  ).toBeDisabled();
});
