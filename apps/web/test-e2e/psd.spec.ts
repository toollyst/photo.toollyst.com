import type { Page } from '@playwright/test';
import {
  initializeCanvas,
  type Layer,
  type Psd,
  readPsd,
  writePsdUint8Array,
} from 'ag-psd';

import {
  callTool,
  dragFiles,
  expect,
  openWithPicker,
  outputPixels,
  stubAgPsd,
  type TestFile,
  test,
  ui,
} from './fixtures';

/*
 * Photoshop files (docs/desktop-strategy.md F4a): a .psd opens as a canvas
 * with its layers as layers, and a photo saves as a .psd with a layer for
 * each of its layers. ag-psd, which the editor loads from jsDelivr, is
 * served from node_modules (`stubAgPsd`); the files here are written and
 * read with the same library.
 */

// Node has no canvas: ag-psd reads pixels into plain image data.
initializeCanvas(
  () => {
    throw new Error('No canvas here');
  },
  (width, height) =>
    ({
      width,
      height,
      data: new Uint8ClampedArray(width * height * 4),
    }) as ImageData,
);

const solid = (width: number, height: number, rgba: number[]) => ({
  width,
  height,
  data: new Uint8ClampedArray(
    Array.from({ length: width * height }, () => rgba).flat(),
  ),
});

const BLUE = [0, 0, 255, 255];
const RED = [255, 0, 0, 255];
const GREEN = [0, 255, 0, 255];
const WHITE = [255, 255, 255, 255];

/**
 * A 200 × 100 file: a blue back, a group at 50 % with a red square, and a
 * green square in a blend mode the app doesn't have, its right half
 * hidden by a layer mask.
 */
const psdFile = (name = 'poster.psd'): TestFile => ({
  name,
  mimeType: 'image/vnd.adobe.photoshop',
  buffer: Buffer.from(
    writePsdUint8Array({
      width: 200,
      height: 100,
      children: [
        {
          name: 'Back',
          left: 0,
          top: 0,
          right: 200,
          bottom: 100,
          imageData: solid(200, 100, BLUE),
        },
        {
          name: 'Badge',
          opacity: 0.5,
          blendMode: 'normal',
          children: [
            {
              name: 'Red',
              left: 20,
              top: 20,
              right: 70,
              bottom: 60,
              imageData: solid(50, 40, RED),
            },
          ],
        },
        {
          name: 'Glow',
          left: 120,
          top: 20,
          right: 170,
          bottom: 60,
          blendMode: 'dissolve',
          imageData: solid(50, 40, GREEN),
          mask: {
            left: 120,
            top: 20,
            right: 145,
            bottom: 60,
            defaultColor: 0,
            imageData: solid(25, 40, WHITE),
          },
        },
      ],
    }),
  ),
});

/** The output's colors at `points`, with the output shown on the canvas. */
async function outputAt(page: Page, points: [number, number][]) {
  await ui(page)
    .stepsPanel.getByRole('button', { name: /^Output/ })
    .click();
  return outputPixels(page, points);
}

const layers = async (page: Page) =>
  JSON.stringify(
    (
      await callTool(
        page,
        'get_photo',
        { photoId: null, detail: 'layers' },
        'ask',
      )
    ).data.layers,
  );

/** Within a little of an RGB color. */
const near = (got: number[], want: number[]) =>
  got.every((value, index) => Math.abs(value - want[index]) <= 3);

test('opening a Photoshop file makes a canvas with its layers', async ({
  page,
}) => {
  const asked = await stubAgPsd(page);
  await page.goto('/');
  await openWithPicker(page, [psdFile()]);
  expect(asked.count).toBeGreaterThan(0);
  const { stepsPanel } = ui(page);
  for (const name of [/^Back Layer/, /^Badge Layer/, /^Glow Layer/]) {
    await expect(stepsPanel.getByRole('button', { name })).toHaveCount(1);
  }
  expect((await layers(page)).match(/layer:bitmap/g)).toHaveLength(3);
  // The blend mode did not come in, and the person is told.
  await expect(
    page.getByText('Some of poster.psd did not come in'),
  ).toBeVisible();
  await expect(page.getByText(/blend modes this app/)).toBeVisible();
  const [back, badge, shown, masked] = await outputAt(page, [
    [0.05, 0.9],
    [0.225, 0.4],
    [0.65, 0.4],
    [0.8, 0.4],
  ]);
  expect(near(back, [0, 0, 255])).toBe(true);
  // The group's 50 %: red half over blue.
  expect(near(badge, [128, 0, 127])).toBe(true);
  // The layer mask shows the left half of the green square only.
  expect(near(shown, [0, 255, 0])).toBe(true);
  expect(near(masked, [0, 0, 255])).toBe(true);
});

test('dropping a Photoshop file opens it as layers too', async ({ page }) => {
  await stubAgPsd(page);
  await page.goto('/');
  await callTool(page, 'new_canvas', {
    width: 400,
    height: 300,
    background: '#ffffff',
    name: 'poster',
    pages: null,
    gap: null,
  });
  await expect(ui(page).photoRows).toHaveCount(1);
  await dragFiles(ui(page).canvas, [psdFile('dropped.psd')], 'drop');
  await expect(ui(page).photoRows).toHaveCount(2);
  expect(await layers(page)).toContain('layer:bitmap');
});

/** The photo as a Photoshop file, as an agent asks for it (export, `format: "psd"`). */
async function exportedPsd(page: Page): Promise<{ psd: Psd; bytes: Buffer }> {
  const exported = (await page.evaluate(() =>
    (
      window as unknown as {
        __photoE2E: {
          callTool(n: string, a: object, m: string): Promise<unknown>;
        };
      }
    ).__photoE2E.callTool(
      'export',
      { photoId: null, saveFor: 'original', format: 'psd' },
      'ask',
    ),
  )) as { content: { resource?: { mimeType: string; blob: string } }[] };
  const [file] = exported.content;
  expect(file.resource?.mimeType).toBe('image/vnd.adobe.photoshop');
  const bytes = Buffer.from(file.resource?.blob ?? '', 'base64');
  return {
    psd: readPsd(bytes, { useImageData: true, skipThumbnail: true }),
    bytes,
  };
}

/** RGBA of a layer's pixels at a point of the file. */
function pixelAt(layer: Layer, x: number, y: number) {
  const data = layer.imageData;
  if (!data) throw new Error('no pixels');
  const at =
    ((y - (layer.top ?? 0)) * data.width + (x - (layer.left ?? 0))) * 4;
  return [...data.data.slice(at, at + 4)];
}

test('a photo saves as a Photoshop file with a layer for each layer', async ({
  page,
}) => {
  await stubAgPsd(page);
  await page.goto('/');
  await callTool(page, 'new_canvas', {
    width: 400,
    height: 300,
    background: '#ffffff',
    name: 'poster',
    pages: null,
    gap: null,
  });
  const { layerId } = (
    await callTool(
      page,
      'add_layer',
      {
        photoId: null,
        toolId: 'layer:shape',
        values: {
          shape: 'rect',
          fill: '#ff0000',
          placement: { x: 0.1, y: 0.1, width: 0.4, height: 0.4, rotation: 0 },
        },
        layerId: null,
      },
      'auto',
    )
  ).data;
  // How the layer mixes with what is under it: the layer's own (a blend on
  // an item stays inside its layer, as the canvas draws it).
  await callTool(
    page,
    'set_values',
    {
      photoId: null,
      stepId: layerId,
      values: { opacity: 40, blend: 'multiply' },
    },
    'auto',
  );
  const { psd, bytes } = await exportedPsd(page);
  expect(psd).toMatchObject({ width: 400, height: 300 });
  const [background, shape] = psd.children ?? [];
  expect(psd.children).toHaveLength(2);
  expect(background).toMatchObject({ name: 'Background', left: 0, top: 0 });
  expect(pixelAt(background, 200, 150)).toEqual([255, 255, 255, 255]);
  // The shape alone, cut to where it draws, its opacity and blend the file's.
  expect(shape).toMatchObject({ blendMode: 'multiply' });
  expect(Math.abs((shape.left ?? 0) - 40)).toBeLessThanOrEqual(1);
  expect(Math.abs((shape.top ?? 0) - 30)).toBeLessThanOrEqual(1);
  expect(shape.opacity).toBeCloseTo(0.4, 2);
  expect(pixelAt(shape, 100, 80)).toEqual([255, 0, 0, 255]);
  // The composite is the photo as it looks.
  expect(psd.imageData?.width).toBe(400);

  // Opened again, the file's layers come back as layers.
  await dragFiles(
    ui(page).canvas,
    [
      {
        name: 'again.psd',
        mimeType: 'image/vnd.adobe.photoshop',
        buffer: bytes,
      },
    ],
    'drop',
  );
  await expect(ui(page).photoRows).toHaveCount(2);
  const listed = await layers(page);
  expect(listed.match(/layer:bitmap/g)).toHaveLength(2);
  expect(listed).toContain('multiply');
});
