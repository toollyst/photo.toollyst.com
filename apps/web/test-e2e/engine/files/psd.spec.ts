import { makePng } from '@photo/test-assets';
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
  expect,
  stubAgPsd,
  type TestFile,
  test,
} from '../../fixtures';
import { openImage, colorsAt as outputColors, pasteFile } from '../agent';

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
          blendMode: 'normal',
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
  return outputColors(page, points);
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
  const file = psdFile();
  const opened = (
    await callTool(page, 'open_image', {
      name: file.name,
      mimeType: file.mimeType,
      data: file.buffer.toString('base64'),
      photoId: null,
    })
  ).data;
  expect(asked.count).toBeGreaterThan(0);
  // Every part of it comes in (all 27 blend modes do, RT-135; their
  // names both ways are psd.test.ts's): nothing is said to be left out.
  expect(opened.skipped).toBeUndefined();
  const read = await layers(page);
  for (const name of ['Back', 'Badge', 'Glow']) {
    expect(read).toContain(`"name":"${name}"`);
  }
  expect(read.match(/layer:bitmap/g)).toHaveLength(3);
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

test('pasting a Photoshop file opens it as layers too', async ({ page }) => {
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
  await pasteFile(page, psdFile('dropped.psd'));
  // The photo opens first, its layers come in after.
  await expect.poll(() => layers(page)).toContain('layer:bitmap');
});

test('a Photoshop file’s adjustment layers open as adjustment layers', async ({
  page,
}) => {
  await stubAgPsd(page);
  await page.goto('/');
  // A gray back, a red square inverted by an Invert clipped to it, and
  // Levels over all lifting the output black to 50.
  const buffer = Buffer.from(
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
          imageData: solid(200, 100, [100, 100, 100, 255]),
        },
        {
          name: 'Square',
          left: 100,
          top: 20,
          right: 160,
          bottom: 80,
          imageData: solid(60, 60, RED),
        },
        { name: 'Invert 1', clipping: true, adjustment: { type: 'invert' } },
        {
          name: 'Levels 1',
          adjustment: {
            type: 'levels',
            channels: [
              {
                shadowInput: 0,
                highlightInput: 255,
                shadowOutput: 50,
                highlightOutput: 255,
                midtoneInput: 1,
              },
            ],
          },
        },
      ],
    }),
  );
  const opened = (
    await callTool(page, 'open_image', {
      name: 'adjusted.psd',
      mimeType: 'image/vnd.adobe.photoshop',
      data: buffer.toString('base64'),
      photoId: null,
    })
  ).data;
  expect(opened.skipped ?? []).toEqual([]);
  const read = await layers(page);
  expect(read).toContain('layer:levels');
  expect(read).toContain('"look":"invert"');
  const [back, square] = await outputAt(page, [
    [0.2, 0.5],
    [0.65, 0.5],
  ]);
  // 50 + 205 × 100 / 255.
  expect(near(back, [130, 130, 130])).toBe(true);
  // Red inverted to cyan, then its black lifted.
  expect(near(square, [50, 255, 255])).toBe(true);

  // Saved again, Levels is still Photoshop's adjustment layer; the clipped
  // Invert goes as its pixels.
  const { psd } = await exportedPsd(page);
  const saved = psd.children ?? [];
  expect(saved.find((layer) => layer.name === 'Levels 1')?.adjustment).toEqual(
    expect.objectContaining({ type: 'levels' }),
  );
  expect(saved.find((layer) => layer.name === 'Invert 1')?.adjustment).toBe(
    undefined,
  );
});

test('a Photoshop shape layer opens as a path, its outline kept', async ({
  page,
}) => {
  await stubAgPsd(page);
  await page.goto('/');
  // A white back and a red shape with a 6 px blue outline inside it; its
  // pixels in the file are green, so what shows is drawn from the shape.
  const corners = [
    [40, 20],
    [160, 20],
    [160, 80],
    [40, 80],
  ];
  const buffer = Buffer.from(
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
          imageData: solid(200, 100, WHITE),
        },
        {
          name: 'Badge',
          left: 40,
          top: 20,
          right: 160,
          bottom: 80,
          imageData: solid(120, 60, GREEN),
          vectorMask: {
            paths: [
              {
                open: false,
                operation: 'combine',
                knots: corners.map(([x, y]) => ({
                  linked: false,
                  points: [x, y, x, y, x, y],
                })),
              },
            ],
          },
          vectorFill: { type: 'color', color: { r: 255, g: 0, b: 0 } },
          vectorStroke: {
            strokeEnabled: true,
            fillEnabled: true,
            lineWidth: { units: 'Pixels', value: 6 },
            lineAlignment: 'inside',
            content: { type: 'color', color: { r: 0, g: 0, b: 255 } },
          },
        },
      ],
    } as never),
  );
  await callTool(page, 'open_image', {
    name: 'shape.psd',
    mimeType: 'image/vnd.adobe.photoshop',
    data: buffer.toString('base64'),
    photoId: null,
  });
  const read = await layers(page);
  expect(read).toContain('layer:path');
  const [inside, outline, outside] = await outputAt(page, [
    [0.5, 0.5],
    // 2 px in from the left edge: in the outline.
    [42 / 200, 0.5],
    [0.1, 0.5],
  ]);
  expect(near(inside, [255, 0, 0])).toBe(true);
  expect(near(outline, [0, 0, 255])).toBe(true);
  expect(near(outside, [255, 255, 255])).toBe(true);

  // Saved again, it is Photoshop's shape layer again, its corners in place.
  const { psd } = await exportedPsd(page);
  const badge = psd.children?.find((layer) => layer.name === 'Badge');
  expect(badge?.vectorFill).toEqual(expect.objectContaining({ type: 'color' }));
  expect(badge?.vectorStroke?.lineAlignment).toBe('inside');
  const knots = badge?.vectorMask?.paths[0].knots ?? [];
  expect(knots.map((knot) => knot.points.slice(2, 4).map(Math.round))).toEqual(
    corners,
  );
});

test('a Photoshop smart object opens as a layer transformed to its corners, its file’s picture on it', async ({
  page,
}) => {
  await stubAgPsd(page);
  await page.goto('/');
  const GUID = '20953ddb-9391-11ec-b4f1-c15674f50bc4';
  // The file it holds: a Photoshop file, red on the left and blue on the right.
  const halves = solid(100, 60, RED);
  for (let y = 0; y < 60; y++) {
    for (let x = 50; x < 100; x++) halves.data.set(BLUE, (y * 100 + x) * 4);
  }
  const inner = writePsdUint8Array({
    width: 100,
    height: 60,
    imageData: halves,
  } as never);
  // Its pixels in the outer file are green: what shows comes from its file.
  const buffer = Buffer.from(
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
          imageData: solid(200, 100, WHITE),
        },
        {
          name: 'Logo',
          left: 50,
          top: 20,
          right: 150,
          bottom: 80,
          imageData: solid(100, 60, GREEN),
          placedLayer: {
            id: GUID,
            type: 'raster',
            transform: [50, 20, 150, 20, 150, 80, 50, 80],
            width: 100,
            height: 60,
          },
        },
      ],
      linkedFiles: [{ id: GUID, name: 'logo.psb', data: inner }],
    } as never),
  );
  await callTool(page, 'open_image', {
    name: 'smart.psd',
    mimeType: 'image/vnd.adobe.photoshop',
    data: buffer.toString('base64'),
    photoId: null,
  });
  const [left, right, outside] = await outputAt(page, [
    [75 / 200, 0.5],
    [125 / 200, 0.5],
    [30 / 200, 0.5],
  ]);
  expect(near(left, [255, 0, 0])).toBe(true);
  expect(near(right, [0, 0, 255])).toBe(true);
  expect(near(outside, [255, 255, 255])).toBe(true);

  // Its transform is the layer's: made smaller, the picture follows.
  const read = (
    await callTool(page, 'get_photo', { photoId: null, detail: null }, 'ask')
  ).data.layers as { groupId?: string; name?: string }[];
  const logo = read.find((layer) => layer.name === 'Logo')?.groupId;
  expect(logo).toBeDefined();
  await callTool(
    page,
    'set_values',
    {
      photoId: null,
      stepId: logo,
      values: {
        placement: { x: 0.25, y: 0.2, width: 0.25, height: 0.6, rotation: 0 },
      },
      props: null,
    },
    'auto',
  );
  const [red, blue, back] = await outputAt(page, [
    [60 / 200, 0.5],
    [90 / 200, 0.5],
    [125 / 200, 0.5],
  ]);
  expect(near(red, [255, 0, 0])).toBe(true);
  expect(near(blue, [0, 0, 255])).toBe(true);
  expect(near(back, [255, 255, 255])).toBe(true);
});

/** A file with a smart object (red left, blue right) blurred 6 px by a smart filter. */
function filteredPsd(): Buffer {
  const GUID = '20953ddb-9391-11ec-b4f1-c15674f50bc4';
  // Red on the left and blue on the right, blurred by a smart filter.
  const halves = solid(100, 60, RED);
  for (let y = 0; y < 60; y++) {
    for (let x = 50; x < 100; x++) halves.data.set(BLUE, (y * 100 + x) * 4);
  }
  const inner = writePsdUint8Array({
    width: 100,
    height: 60,
    imageData: halves,
  } as never);
  return Buffer.from(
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
          imageData: solid(200, 100, WHITE),
        },
        {
          name: 'Logo',
          left: 50,
          top: 20,
          right: 150,
          bottom: 80,
          imageData: solid(100, 60, GREEN),
          placedLayer: {
            id: GUID,
            type: 'raster',
            transform: [50, 20, 150, 20, 150, 80, 50, 80],
            width: 100,
            height: 60,
            filter: {
              enabled: true,
              validAtPosition: true,
              maskEnabled: false,
              maskLinked: true,
              maskExtendWithWhite: true,
              list: [
                {
                  type: 'gaussian blur',
                  name: 'Gaussian Blur',
                  opacity: 1,
                  blendMode: 'normal',
                  enabled: true,
                  hasOptions: true,
                  foregroundColor: { r: 0, g: 0, b: 0 },
                  backgroundColor: { r: 255, g: 255, b: 255 },
                  filter: { radius: { units: 'Pixels', value: 6 } },
                },
              ],
            },
          },
        },
      ],
      linkedFiles: [{ id: GUID, name: 'logo.psb', data: inner }],
    } as never),
  );
}

test('a smart object’s smart filters open as filter layers over it', async ({
  page,
}) => {
  await stubAgPsd(page);
  await page.goto('/');
  const buffer = filteredPsd();
  await callTool(page, 'open_image', {
    name: 'filtered.psd',
    mimeType: 'image/vnd.adobe.photoshop',
    data: buffer.toString('base64'),
    photoId: null,
  });
  expect(await layers(page)).toContain('layer:blur');
  const [left, seam, right] = await outputAt(page, [
    [72 / 200, 0.5],
    [100 / 200, 0.5],
    [128 / 200, 0.5],
  ]);
  // Its picture, blurred where red meets blue; away from that, as it was.
  expect(left[0]).toBeGreaterThan(240);
  expect(left[2]).toBeLessThan(15);
  expect(right[2]).toBeGreaterThan(240);
  expect(right[0]).toBeLessThan(15);
  expect(seam[0]).toBeGreaterThan(60);
  expect(seam[2]).toBeGreaterThan(60);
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
  // And Photoshop's shape layer, so it stays a shape there.
  expect(shape.vectorFill).toEqual(expect.objectContaining({ type: 'color' }));
  // The composite is the photo as it looks.
  expect(psd.imageData?.width).toBe(400);

  // Opened again, the file's layers come back as layers: the background
  // as its pixels, the shape as a shape.
  await openImage(page, {
    name: 'again.psd',
    mimeType: 'image/vnd.adobe.photoshop',
    buffer: bytes,
  });
  const listed = await layers(page);
  expect(listed.match(/layer:bitmap/g)).toHaveLength(1);
  expect(listed).toContain('layer:path');
  expect(listed).toContain('multiply');
});

test('patterns save as the file’s own, and open the same', async ({ page }) => {
  await stubAgPsd(page);
  await page.goto('/');
  const made = async (name: string, input: object) =>
    (await callTool(page, name, { photoId: null, ...input }, 'auto')).data;
  await made('new_canvas', {
    ...{ width: 400, height: 300, background: '#ffffff', name: 'poster' },
    ...{ pages: null, gap: null },
  });
  const shape = (x: number, rotation: number, values: object) =>
    made('add_layer', {
      toolId: 'layer:shape',
      values: {
        ...{ shape: 'rect', fill: '#ff0000' },
        placement: { x, y: 0.2, width: 0.3, height: 0.5, rotation },
        ...values,
      },
      layerId: null,
    });
  const { layerId } = await shape(0.1, 0, {});
  await made('set_values', {
    stepId: layerId,
    values: {
      ...{ styleStroke: true, styleStrokeWidth: 5, styleStrokeFill: 'pattern' },
      ...{ styleStrokePattern: 'checker', styleStrokePatternSize: 20 },
      ...{ styleStrokeColor: '#0000ff', styleStrokePatternAngle: 30 },
    },
  });
  // A green picture of 24 × 16, a white stripe across it, over the shape.
  const href = `data:image/png;base64,${makePng(24, 16, { color: [0, 160, 0] }).toString('base64')}`;
  await made('swatches', {
    ...{ kind: 'pattern', action: 'apply', id: null, name: null, swatch: null },
    ...{ style: null, to: { layers: [layerId] } },
    pattern: { picture: href, on: 'overlay', size: 16, x: 30 },
  });
  await shape(0.55, 30, {
    ...{ fillStyle: 'pattern', fillPattern: 'stripes' },
    ...{ fillPatternBackground: '#ffff00', fillPatternSize: 24 },
  });
  const points = Array.from({ length: 200 }, (_, i): [number, number] => [
    ((i % 20) + 0.5) / 20,
    (Math.floor(i / 20) + 0.5) / 10,
  ]);
  const before = await outputAt(page, points);
  const { psd, bytes } = await exportedPsd(page);
  // The picture, the checker and the stripes, each once.
  expect(psd.patterns).toHaveLength(3);
  const [, left, right] = psd.children ?? [];
  expect(left.effects?.patternOverlay?.pattern?.id).toBeTruthy();
  expect(left.effects?.stroke?.[0].fillType).toBe('pattern');
  expect(right.vectorFill?.type).toBe('pattern');
  // Out of the pixels: Photoshop draws it over them.
  expect(pixelAt(left, 90, 120)).toEqual([255, 0, 0, 255]);
  await openImage(page, {
    name: 'again.psd',
    mimeType: 'image/vnd.adobe.photoshop',
    buffer: bytes,
  });
  const after = await outputAt(page, points);
  const apart = after.filter((color, i) => !near(color, before[i]));
  // Edges of a stripe or a square may be a little softer: a picture is drawn there.
  expect(apart.length).toBeLessThan(points.length / 20);
  expect(new Set(before.map(String)).size).toBeGreaterThan(4);
});

test('a moved layer saves as a smart object holding it unmoved, and opens the same', async ({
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
  );
  // The layer (its board) moved as a whole: half the size, turned.
  const read = (
    await callTool(page, 'get_photo', { photoId: null, detail: null }, 'ask')
  ).data.layers as { groupId?: string }[];
  const board = read.find((layer) => layer.groupId)?.groupId;
  expect(board).toBeDefined();
  await callTool(
    page,
    'set_values',
    {
      photoId: null,
      stepId: board,
      values: {
        placement: { x: 0.25, y: 0.25, width: 0.5, height: 0.5, rotation: 30 },
      },
      props: null,
    },
    'auto',
  );
  // Where the rectangle's middle lands, whichever way it turns.
  const points: [number, number][] = [
    [180.4 / 400, 104 / 300],
    [160.4 / 400, 138.6 / 300],
    [0.05, 0.05],
    [0.9, 0.9],
  ];
  const before = await outputAt(page, points);
  expect(before.some((color) => near(color, [255, 0, 0]))).toBe(true);

  const { psd, bytes } = await exportedPsd(page);
  const [, layer] = psd.children ?? [];
  const placed = layer.placedLayer;
  expect(placed?.type).toBe('raster');
  // It holds the rectangle unmoved: 160 × 120, red.
  expect(placed).toMatchObject({ width: 160, height: 120 });
  const [file] = psd.linkedFiles ?? [];
  expect(file.id).toBe(placed?.id);
  expect([...(file.data ?? []).slice(1, 4)]).toEqual([0x50, 0x4e, 0x47]);
  // At half its size, turned 30°.
  const [x0, y0, x1, y1, , , x3, y3] = placed?.transform ?? [];
  expect(Math.hypot(x1 - x0, y1 - y0)).toBeCloseTo(80, 0);
  expect(Math.hypot(x3 - x0, y3 - y0)).toBeCloseTo(60, 0);
  expect(
    Math.abs(Math.abs((Math.atan2(y1 - y0, x1 - x0) * 180) / Math.PI) - 30),
  ).toBeLessThan(0.5);

  // Opened again: a layer moved to those corners with the file on it.
  await openImage(page, {
    name: 'again.psd',
    mimeType: 'image/vnd.adobe.photoshop',
    buffer: bytes,
  });
  const after = await outputAt(page, points);
  after.forEach((color, i) => {
    // Away from the rectangle's edge, where resampling may differ a little.
    if (near(before[i], [255, 0, 0]) || near(before[i], [255, 255, 255])) {
      expect(near(color, before[i])).toBe(true);
    }
  });
  expect(after.some((color) => near(color, [255, 0, 0]))).toBe(true);
});

test('a smart object with smart filters saves back with them, and opens the same', async ({
  page,
}) => {
  await stubAgPsd(page);
  await page.goto('/');
  await openImage(page, {
    name: 'filtered.psd',
    mimeType: 'image/vnd.adobe.photoshop',
    buffer: filteredPsd(),
  });
  const points: [number, number][] = [
    [72 / 200, 0.5],
    [100 / 200, 0.5],
    [128 / 200, 0.5],
  ];
  const before = await outputAt(page, points);

  const { psd, bytes } = await exportedPsd(page);
  const logo = (psd.children ?? []).find((layer) => layer.placedLayer);
  // The smart object, and its blur as a smart filter of 6 px again.
  expect(logo?.placedLayer?.filter?.list).toMatchObject([
    { type: 'gaussian blur', enabled: true },
  ]);
  const [blur] = logo?.placedLayer?.filter?.list ?? [];
  expect(
    (blur as { filter: { radius: { value: number } } }).filter.radius.value,
  ).toBeCloseTo(6, 3);

  await openImage(page, {
    name: 'again.psd',
    mimeType: 'image/vnd.adobe.photoshop',
    buffer: bytes,
  });
  expect(await layers(page)).toContain('layer:blur');
  const after = await outputAt(page, points);
  after.forEach((color, i) => {
    expect(near(color, before[i])).toBe(true);
  });
});

test('saved selections go out as alpha channels and come back as selections', async ({
  page,
}) => {
  await stubAgPsd(page);
  await page.goto('/');
  await callTool(page, 'new_canvas', {
    width: 200,
    height: 100,
    background: '#ffffff',
    name: 'channels',
    pages: null,
    gap: null,
  });
  const area = {
    photoId: null,
    how: 'replace',
    tolerance: null,
    contiguous: null,
    layerId: null,
    range: null,
    colors: null,
    strokes: null,
    channel: null,
    mask: null,
    people: null,
  };
  await callTool(
    page,
    'select_area',
    { ...area, kind: 'rect', xy: [0, 0, 0.5, 1] },
    'auto',
  );
  await callTool(
    page,
    'channels',
    { photoId: null, action: 'save', id: null, name: 'Left half', how: null },
    'auto',
  );
  const { psd, bytes } = await exportedPsd(page);
  expect(psd.imageResources?.alphaChannelNames).toEqual(['Left half']);
  expect(psd.children?.map((layer) => layer.name)).toEqual(['Background']);

  await openImage(page, {
    name: 'again.psd',
    mimeType: 'image/vnd.adobe.photoshop',
    buffer: bytes,
  });
  const read = await callTool(
    page,
    'get_photo',
    { photoId: null, detail: null },
    'auto',
  );
  const [channel] = read.data.channels as { id: string; name: string }[];
  expect(channel.name).toBe('Left half');
  await callTool(
    page,
    'channels',
    { photoId: null, action: 'load', id: channel.id, name: null, how: null },
    'auto',
  );
  await callTool(
    page,
    'selection',
    {
      photoId: null,
      action: 'fill',
      ids: null,
      amount: null,
      color: '#ff0000',
      refine: null,
    },
    'auto',
  );
  const [inside, outside] = await outputColors(page, [
    [0.25, 0.5],
    [0.75, 0.5],
  ]);
  expect(near(inside, [255, 0, 0])).toBe(true);
  expect(near(outside, [255, 255, 255])).toBe(true);
});
