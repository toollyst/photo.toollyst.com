import type { Page } from '@playwright/test';

import { expect, test } from '../../fixtures';
import {
  addLayer,
  box,
  call,
  type Exported,
  exported,
  newCanvas,
  photoOf,
  setValues,
  start,
  textOf,
} from '../agent';

/*
 * Type past plain lines, as an agent sets it: text along a path, vertical
 * type, warped text and OpenType features. Each is checked on the finished
 * picture, by where its ink is. The fonts' files for outlines are stood in
 * for (`outlineFonts`: a font whose letters are boxes 700 units tall).
 */

/** A black 400 × 300 canvas. */
async function poster(page: Page) {
  await start(page);
  return newCanvas(page, 400, 300, '#000000', 'type');
}

type Ink = { left: number; top: number; right: number; bottom: number };

/**
 * The box around the light pixels of a finished picture (in its pixels),
 * within `area` (0–1), and the points of ink, for where they are.
 */
function inkOf(
  page: Page,
  file: Pick<Exported, 'base64' | 'mimeType'>,
  area = { x: 0, y: 0, width: 1, height: 1 },
): Promise<{ box: Ink | null; points: [number, number][] }> {
  return page.evaluate(
    async ({ data, type, area }) => {
      const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
      const blob = new Blob([bytes], { type });
      let source: CanvasImageSource;
      let width: number;
      let height: number;
      if (type === 'image/svg+xml') {
        const url = URL.createObjectURL(blob);
        const image = new Image();
        image.src = url;
        await image.decode();
        URL.revokeObjectURL(url);
        source = image;
        width = image.naturalWidth;
        height = image.naturalHeight;
      } else {
        const bitmap = await createImageBitmap(blob);
        source = bitmap;
        width = bitmap.width;
        height = bitmap.height;
      }
      const canvas = new OffscreenCanvas(width, height);
      const context = canvas.getContext('2d');
      if (!context) throw new Error('no canvas');
      context.drawImage(source, 0, 0);
      const pixels = context.getImageData(0, 0, width, height).data;
      const x0 = Math.floor(area.x * width);
      const y0 = Math.floor(area.y * height);
      const x1 = Math.ceil((area.x + area.width) * width);
      const y1 = Math.ceil((area.y + area.height) * height);
      let box: Ink | null = null;
      const points: [number, number][] = [];
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const i = (y * width + x) * 4;
          if (pixels[i] + pixels[i + 1] + pixels[i + 2] < 384) continue;
          if ((x + y) % 3 === 0) points.push([x, y]);
          box = box
            ? {
                left: Math.min(box.left, x),
                top: Math.min(box.top, y),
                right: Math.max(box.right, x + 1),
                bottom: Math.max(box.bottom, y + 1),
              }
            : { left: x, top: y, right: x + 1, bottom: y + 1 };
        }
      }
      return { box, points };
    },
    { data: file.base64, type: file.mimeType, area },
  );
}

const inkNow = async (page: Page) => inkOf(page, await exported(page, {}));

const sizeOf = (ink: Ink | null) => ({
  width: ink ? ink.right - ink.left : 0,
  height: ink ? ink.bottom - ink.top : 0,
});

const layers = async (page: Page) =>
  textOf((await photoOf(page, null, 'layers')).layers);

/** A line from the bottom left of its box to the top right. */
const DIAGONAL = [
  {
    closed: false,
    points: [
      { x: 0, y: 1, in: null, out: null },
      { x: 1, y: 0, in: null, out: null },
    ],
  },
];

const onPath = (page: Page, textId: string, pathId: string) =>
  call(page, 'layer', {
    photoId: null,
    id: textId,
    action: 'on_path',
    name: null,
    with: [pathId],
  });

test('text runs along a path, turned with it, and takes the path in', async ({
  page,
}) => {
  await poster(page);
  const text = await addLayer(page, 'layer:text', {
    text: 'HHHHHHHHHH',
    color: '#ffffff',
    size: 8,
  });
  const path = await addLayer(page, 'layer:path', {
    path: DIAGONAL,
    placement: box(0.1, 0.1, 0.8, 0.8),
    fill: 'transparent',
    strokeWidth: 0,
  });
  expect(
    await onPath(page, text.stepId as string, path.stepId as string),
  ).toMatchObject({ changed: true, did: 'Put text on path' });
  const listed = await layers(page);
  expect(listed).not.toContain('layer:path');
  expect(listed).toContain('"path"');

  const { box: ink, points } = await inkNow(page);
  const { width, height } = sizeOf(ink);
  // Up the diagonal from its start: as tall as it is wide, far more than a
  // line of letters 24 px high.
  expect(width).toBeGreaterThan(100);
  expect(height).toBeGreaterThan(70);
  expect(ink?.left).toBeLessThan(60);
  expect(ink?.bottom).toBeGreaterThan(240);
  // Every letter stands on the line from (40, 270) to (360, 30), just above it.
  const off = points.map(([x, y]) => (3 * (x - 40) + 4 * (y - 270)) / 5);
  expect(Math.max(...off)).toBeLessThan(6);
  expect(Math.min(...off)).toBeGreaterThan(-36);

  // From halfway along, it starts further up.
  await setValues(page, text.stepId as string, { pathStart: 50 });
  const started = (await inkNow(page)).box;
  expect(started?.left).toBeGreaterThan(180);
});

test('text too long for its path says so in check', async ({ page }) => {
  await poster(page);
  const text = await addLayer(page, 'layer:text', {
    text: 'A very long line of text for a short path',
    color: '#ffffff',
    size: 8,
  });
  const path = await addLayer(page, 'layer:path', {
    path: DIAGONAL,
    placement: box(0.4, 0.4, 0.1, 0.1),
  });
  await onPath(page, text.stepId as string, path.stepId as string);
  const checked = await call(page, 'check', { photoId: null }, 'ask');
  expect(checked.findings).toContainEqual(
    expect.objectContaining({ issue: 'past-path', id: text.stepId }),
  );
});

test('text round a circle is checked where its letters are', async ({
  page,
}) => {
  await poster(page);
  // A name across the top of a circle, and a mark in its middle.
  const text = await addLayer(page, 'layer:text', {
    text: 'BADGE',
    color: '#ffffff',
    size: 8,
    align: 'center',
    pathStart: 25,
  });
  const circle = await addLayer(page, 'layer:shape', {
    shape: 'ellipse',
    fill: 'transparent',
    placement: box(0.2, 0.1, 0.6, 0.8),
  });
  await onPath(page, text.stepId as string, circle.stepId as string);
  const mark = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ffffff',
    placement: box(0.45, 0.45, 0.1, 0.1),
  });
  const checked = await call(page, 'check', { photoId: null }, 'ask');
  expect(checked.findings).not.toContainEqual(
    expect.objectContaining({
      issue: 'overlap',
      ids: expect.arrayContaining([mark.stepId]),
    }),
  );
});

test('vertical type runs down in columns, right to left', async ({ page }) => {
  await poster(page);
  const text = await addLayer(page, 'layer:text', {
    text: 'HELLO',
    color: '#ffffff',
    size: 8,
    position: 'top-right',
  });
  const across = sizeOf((await inkNow(page)).box);
  expect(across.width).toBeGreaterThan(across.height * 2);

  await setValues(page, text.stepId as string, { orientation: 'vertical' });
  const { box: down } = await inkNow(page);
  const tall = sizeOf(down);
  // Its letters lie on their side down one column, by the right edge.
  expect(tall.height).toBeGreaterThan(tall.width * 2);
  expect(tall.height).toBeCloseTo(across.width, -1);
  expect(down?.right).toBeGreaterThan(360);

  // Upright, each letter takes an em of the column.
  await setValues(page, text.stepId as string, { upright: true });
  const upright = sizeOf((await inkNow(page)).box);
  expect(upright.height).toBeGreaterThan(5 * 20);
  expect(upright.width).toBeLessThan(across.height * 1.6);
});

test('vertical type sets a short number across its column', async ({
  page,
}) => {
  await poster(page);
  const text = await addLayer(page, 'layer:text', {
    text: '123',
    color: '#ffffff',
    size: 10,
    position: 'top-right',
    orientation: 'vertical',
  });
  // On their side, the digits run down the column.
  const down = sizeOf((await inkNow(page)).box);
  expect(down.height).toBeGreaterThan(down.width * 1.5);

  // Across, the three sit side by side in one em of the column.
  await setValues(page, text.stepId as string, { acrossDigits: 3 });
  const across = sizeOf((await inkNow(page)).box);
  expect(across.height).toBeLessThan(down.height * 0.7);
  expect(across.width).toBeGreaterThan(across.height * 0.8);
});

test('warped text bends as a whole and stays text', async ({
  page,
  outlineFonts,
}) => {
  await poster(page);
  const text = await addLayer(page, 'layer:text', {
    text: 'WARPED',
    color: '#ffffff',
    position: 'free',
    placement: box(0.1, 0.4, 0.8, 0.2),
  });
  const flat = sizeOf((await inkNow(page)).box);
  await setValues(page, text.stepId as string, {
    warp: 'arc',
    warpBend: 100,
  });
  const bent = sizeOf((await inkNow(page)).box);
  // An arc of half a circle: its ends come down, far below a line of text.
  expect(bent.height).toBeGreaterThan(flat.height * 2);
  expect(bent.width).toBeLessThan(flat.width);
  expect(await layers(page)).toContain('layer:text');

  // In a Google font, an SVG keeps the bent letters as vectors.
  await setValues(page, text.stepId as string, { font: 'g:Inter' });
  const svg = await exported(page, { format: 'svg' });
  const markup = svg.bytes.toString('utf8');
  expect(outlineFonts.length).toBeGreaterThan(0);
  expect(markup).not.toContain('<image ');
  expect(markup).toContain('<path d="M ');
  const drawn = sizeOf((await inkOf(page, svg)).box);
  expect(drawn.height).toBeGreaterThan(flat.height * 2);
});

test('small caps come from the font, or are made from its capitals', async ({
  page,
  outlineFonts,
}) => {
  await poster(page);
  const look = {
    font: 'g:Inter',
    color: '#ffffff',
    size: 20,
    smallCaps: 'small',
  };
  await addLayer(page, 'layer:text', {
    ...look,
    text: 'AAAA',
    position: 'top-left',
  });
  await addLayer(page, 'layer:text', {
    ...look,
    text: 'aaaa',
    position: 'bottom-left',
  });
  const file = await exported(page, {});
  const capitals = sizeOf(
    (await inkOf(page, file, { x: 0, y: 0, width: 1, height: 0.5 })).box,
  );
  const small = sizeOf(
    (await inkOf(page, file, { x: 0, y: 0.5, width: 1, height: 0.5 })).box,
  );
  // The stand-in font has no small capitals: its capitals at three quarters.
  expect(outlineFonts.length).toBeGreaterThan(0);
  expect(small.height / capitals.height).toBeCloseTo(0.75, 1);
  expect(small.width / capitals.width).toBeCloseTo(0.75, 1);
});

test('live effects on text change its letters and leave it text', async ({
  page,
  outlineFonts,
}) => {
  await poster(page);
  const text = await addLayer(page, 'layer:text', {
    text: 'TEXT',
    color: '#ffffff',
    font: 'g:Inter',
    size: 12,
    position: 'center',
  });
  // Drawn from its letters' outlines, as any text with effects.
  const offset = (amount: number) =>
    setValues(page, text.stepId as string, {
      effects: [{ type: 'offset', amount, join: 'miter', miterLimit: 4 }],
    });
  await offset(0.01);
  const plain = sizeOf((await inkNow(page)).box);
  // Offset by 3% of the 300 px side: 9 px out all round.
  await offset(3);
  const grown = sizeOf((await inkNow(page)).box);
  expect(outlineFonts.length).toBeGreaterThan(0);
  expect(grown.width - plain.width).toBeGreaterThan(14);
  expect(grown.width - plain.width).toBeLessThan(22);
  expect(grown.height - plain.height).toBeGreaterThan(14);
  expect(await layers(page)).toContain('layer:text');

  // An SVG has the letters as vectors, grown as much.
  const svg = await exported(page, { format: 'svg' });
  expect(svg.bytes.toString('utf8')).not.toContain('<image ');
  const drawn = sizeOf((await inkOf(page, svg)).box);
  await offset(0.01);
  const before = sizeOf(
    (await inkOf(page, await exported(page, { format: 'svg' }))).box,
  );
  expect(
    Math.abs(drawn.width - before.width - (grown.width - plain.width)),
  ).toBeLessThan(3);
});

test('text with an effect is set on the canvas where an SVG sets it', async ({
  page,
  outlineFonts,
}) => {
  await poster(page);
  const text = await addLayer(page, 'layer:text', {
    text: 'TEXT',
    color: '#ffffff',
    font: 'g:Inter',
    size: 12,
    position: 'center',
  });
  await setValues(page, text.stepId as string, {
    effects: [{ type: 'offset', amount: 0.01 }],
  });
  // Both its letters' outlines, laid out by the same measures.
  const canvas = (await inkNow(page)).box;
  const svg = (await inkOf(page, await exported(page, { format: 'svg' }))).box;
  expect(outlineFonts.length).toBeGreaterThan(0);
  if (!canvas || !svg) throw new Error('no ink');
  for (const side of ['left', 'top', 'right', 'bottom'] as const) {
    expect(Math.abs(canvas[side] - svg[side]), side).toBeLessThanOrEqual(1);
  }
});

test('an appearance entry’s own effect grows it alone on text’s letters', async ({
  page,
  outlineFonts,
}) => {
  await poster(page);
  // Gray letters (not ink) over a white fill behind them, grown past them.
  const text = await addLayer(page, 'layer:text', {
    text: 'TEXT',
    color: '#202020',
    font: 'g:Inter',
    size: 12,
    position: 'center',
  });
  const behind = (amount: number) =>
    setValues(page, text.stepId as string, {
      appearance: [
        {
          type: 'fill',
          color: '#ffffff',
          behind: true,
          effects: [{ type: 'offset', amount, join: 'miter' }],
        },
      ],
    });
  // 5% of the font size out all round (12% of the 300 px side: 36 px).
  await behind(5);
  const near = sizeOf((await inkNow(page)).box);
  // 25%: 7 px more a side.
  await behind(25);
  const grown = sizeOf((await inkNow(page)).box);
  expect(outlineFonts.length).toBeGreaterThan(0);
  expect(grown.width - near.width).toBeGreaterThan(11);
  expect(grown.width - near.width).toBeLessThan(18);
  expect(grown.height - near.height).toBeGreaterThan(11);
  expect(grown.height - near.height).toBeLessThan(18);
  // Kept as the entry's own effect, the text still text.
  expect(await layers(page)).toContain('offset');

  // An SVG draws the entry grown as much, as vectors.
  const svg = await exported(page, { format: 'svg' });
  expect(svg.bytes.toString('utf8')).not.toContain('<image ');
  const drawn = sizeOf((await inkOf(page, svg)).box);
  await behind(5);
  const before = sizeOf(
    (await inkOf(page, await exported(page, { format: 'svg' }))).box,
  );
  expect(
    Math.abs(drawn.width - before.width - (grown.width - near.width)),
  ).toBeLessThan(3);
});
