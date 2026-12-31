import { expect, test } from '../../fixtures';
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
  unzip,
} from '../agent';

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

test('slices side by side are the picture again, at any size', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 201, 99, '#ffffff');
  for (const [x, turn] of [
    [0.1, 20],
    [0.45, -35],
  ] as const) {
    await addLayer(page, 'layer:shape', {
      shape: 'star',
      fill: '#ff0000',
      strokeWidth: 3,
      stroke: '#0000ff',
      placement: { ...box(x, 0.1, 0.4, 0.8), rotation: turn },
    });
  }
  for (const scale of [1, 1.5, 2]) {
    await call(page, 'slices', { ...NONE, action: 'remove' }).catch(() => {});
    await call(page, 'slices', {
      ...NONE,
      action: 'scales',
      scales: [{ scale, suffix: '', format: 'png' }],
    });
    // The whole as one, then in twelve.
    await call(page, 'slices', {
      ...NONE,
      action: 'add',
      box: { x: 0, y: 0, width: 201, height: 99 },
    });
    const whole = await exported(page, { format: 'slices' });
    await call(page, 'slices', {
      ...NONE,
      action: 'divide',
      columns: 4,
      rows: 3,
    });
    const files = unzip((await exported(page, { format: 'slices' })).bytes);
    expect(files).toHaveLength(12);
    const differs = await page.evaluate(
      async ({ whole, files }) => {
        const open = async (base64: string) =>
          createImageBitmap(
            await (await fetch(`data:image/png;base64,${base64}`)).blob(),
            { premultiplyAlpha: 'none', colorSpaceConversion: 'none' },
          );
        const all = await open(whole);
        const pixels = (
          draw: (on: OffscreenCanvasRenderingContext2D) => void,
        ) => {
          const canvas = new OffscreenCanvas(all.width, all.height);
          const on = canvas.getContext('2d');
          if (!on) throw new Error('no canvas');
          draw(on);
          return on.getImageData(0, 0, all.width, all.height).data;
        };
        const cells = await Promise.all(files.map(open));
        const joined = pixels((on) => {
          let y = 0;
          for (let row = 0; row < 3; row++) {
            let x = 0;
            for (let column = 0; column < 4; column++) {
              const cell = cells[row * 4 + column];
              on.drawImage(cell, x, y);
              x += cell.width;
            }
            y += cells[row * 4].height;
          }
        });
        const asked = pixels((on) => on.drawImage(all, 0, 0));
        return asked.reduce((sum, v, i) => sum + Number(v !== joined[i]), 0);
      },
      {
        whole: whole.base64,
        files: files.map(({ bytes }) => bytes.toString('base64')),
      },
    );
    expect(differs, `${scale}x`).toBe(0);
  }
});

test('an asset between pixels, hidden, in a room of its own, as pixels and as vectors', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 200, 100, '#ffffff');
  // 64 × 40 px, at the canvas's left edge and between its pixels.
  const tile = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff0000',
    placement: box(3.4 / 200, 18.7 / 100, 64 / 200, 40 / 100),
  });
  await addLayer(page, 'layer:shape', {
    shape: 'ellipse',
    fill: '#00ff00',
    placement: box(0, 0, 0.5, 1),
  });
  await call(page, 'slices', {
    ...NONE,
    action: 'add',
    name: 'Tile',
    of: tile.layerId,
    alone: true,
    scales: [
      { scale: 1, suffix: '', format: 'png' },
      { scale: 3, suffix: '@3x', format: 'png' },
      { scale: 1, suffix: '', format: 'svg' },
    ],
  });
  await call(page, 'set_hidden', {
    photoId: null,
    id: tile.layerId,
    hidden: true,
  });
  const read = async () => {
    const files = unzip((await exported(page, { format: 'slices' })).bytes);
    return Promise.all(
      files.map(async ({ name, bytes }) => {
        const isSvg = name.endsWith('.svg');
        const { width, height, pixels } = await decode(
          page,
          {
            base64: bytes.toString('base64'),
            mimeType: isSvg ? 'image/svg+xml' : 'image/png',
          },
          [
            [0.5, 0.5],
            [0.004, 0.5],
            [0.996, 0.5],
          ],
        );
        return {
          name,
          width,
          height,
          pixels,
          text: isSvg ? String(bytes) : '',
        };
      }),
    );
  };
  const [one, three, svg] = await read();
  expect([one, three, svg].map(({ name }) => name)).toEqual([
    'Tile.png',
    'Tile@3x.png',
    'Tile.svg',
  ]);
  expect([one.width, one.height]).toEqual([64, 40]);
  expect([three.width, three.height]).toEqual([192, 120]);
  // Its edges as sharp as its middle, the green over it nowhere.
  for (const { pixels } of [one, three, svg]) {
    for (const pixel of pixels) expect(near(pixel, RED)).toBe(true);
  }
  expect(svg.text).toContain('viewBox="0 0 64 40"');
  expect(svg.text).not.toContain('<image');

  // On 100 × 100 it stands in the middle, past the canvas's edge too.
  await call(page, 'slices', {
    ...NONE,
    action: 'change',
    id: 'Tile',
    room: { width: 100, height: 100 },
  });
  const roomy = await read();
  expect(roomy.map(({ width, height }) => [width, height])).toEqual([
    [100, 100],
    [300, 300],
    [100, 100],
  ]);
  expect(roomy[2].text).toContain('viewBox="0 0 100 100"');
  for (const { pixels } of roomy) {
    expect(near(pixels[0], RED)).toBe(true);
    expect(pixels[1][3]).toBe(0);
    expect(pixels[2][3]).toBe(0);
  }
  // Larger than its room it is made smaller, whole.
  await call(page, 'slices', {
    ...NONE,
    action: 'change',
    id: 'Tile',
    room: { width: 32, height: 32 },
  });
  const small = await read();
  expect([small[0].width, small[0].height]).toEqual([32, 32]);
  for (const { pixels } of small) {
    for (const pixel of pixels) expect(near(pixel, RED)).toBe(true);
  }
});

test('an asset drawn on its own part of the canvas is as on all of it', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await start(page);
  // Clear, so what is cut from the finished picture is the layer alone too.
  await newCanvas(page, 900, 600, 'transparent');
  const at = (x: number, y: number, w: number, h: number) =>
    box(x / 900, y / 600, w / 900, h / 600);
  const layers: Record<string, [string, Record<string, unknown>][]> = {
    outlined: [
      [
        'layer:shape',
        {
          shape: 'star',
          fill: '#ff8800',
          stroke: '#0033aa',
          strokeWidth: 4,
          placement: at(300, 200, 120, 90),
        },
      ],
    ],
    past: [
      ['layer:shape', { shape: 'ellipse', placement: at(-40, -30, 160, 120) }],
    ],
    soft: [
      ['layer:shape', { shape: 'rect', placement: at(600, 300, 100, 100) }],
      ['layer:blur', { method: 'gaussian', radius: 1 }],
    ],
    painted: [
      [
        'layer:paint',
        {
          strokes: [
            {
              size: 5,
              points: [0.6, 0.7, 0.7, 0.8, 0.8, 0.72],
              color: '#cc0044',
              erase: false,
              soft: null,
            },
          ],
        },
      ],
    ],
  };
  await call(page, 'slices', {
    ...NONE,
    action: 'scales',
    scales: [1, 2, 3].map((scale) => ({
      scale,
      suffix: `@${scale}`,
      format: 'png',
    })),
  });
  for (const [name, of] of Object.entries(layers)) {
    let layerId: string | null = null;
    for (const [toolId, values] of of) {
      const made = await call(page, 'add_layer', {
        photoId: null,
        toolId,
        values,
        layerId,
      });
      layerId ??= made.layerId as string;
    }
    for (const alone of [true, false]) {
      await call(page, 'slices', {
        ...NONE,
        action: 'add',
        name: alone ? 'alone' : 'cut',
        of: layerId,
        alone,
      });
    }
    const files = unzip((await exported(page, { format: 'slices' })).bytes);
    for (const scale of [1, 2, 3]) {
      const [alone, cut] = ['alone', 'cut'].map((which) => {
        const file = files.find(
          (each) => each.name === `${which}@${scale}.png`,
        );
        return file?.bytes.toString('base64') ?? '';
      });
      const worst = await page.evaluate(
        async ([a, b]) => {
          const read = async (base64: string) => {
            const bitmap = await createImageBitmap(
              await (await fetch(`data:image/png;base64,${base64}`)).blob(),
            );
            const { width, height } = bitmap;
            const on = new OffscreenCanvas(width, height).getContext('2d');
            on?.drawImage(bitmap, 0, 0);
            const data = on?.getImageData(0, 0, width, height).data;
            return { width, height, data: data ?? new Uint8ClampedArray() };
          };
          const [one, two] = [await read(a), await read(b)];
          if (one.width !== two.width || one.height !== two.height) return 999;
          let most = 0;
          for (let i = 3; i < one.data.length; i += 4) {
            const [x, y] = [one.data[i], two.data[i]];
            // As it is seen on black: a color hardly there says little.
            for (const c of [1, 2, 3]) {
              const by = one.data[i - c] * x - two.data[i - c] * y;
              most = Math.max(most, Math.abs(by) / 255);
            }
            most = Math.max(most, Math.abs(x - y));
          }
          return most;
        },
        [alone, cut],
      );
      // A blur works on copies of the picture it is given, cut elsewhere.
      const most = name === 'soft' ? 40 : 8;
      expect.soft(worst, `${name} at ${scale}x`).toBeLessThanOrEqual(most);
    }
    await call(page, 'slices', { ...NONE, action: 'remove' });
    await call(page, 'remove', { photoId: null, id: layerId });
  }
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
