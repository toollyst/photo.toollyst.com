import { expect, test } from '../fixtures';
import {
  addLayer,
  box,
  colorsAt,
  heldAt,
  newCanvas,
  output,
  setValues,
  start,
} from './agent';

/*
 * Photoshop's Filter menu, each a layer an agent (and later a person)
 * puts on: the blurs, distort, stylize, median and high pass. The pixel
 * math is checked in the engine's Vitest; here each one runs in the
 * worker over a photo and changes only what it should.
 */

/** A black canvas with a white block in the middle. */
async function block(page: Parameters<typeof start>[0]) {
  await start(page);
  await newCanvas(page, 400, 100, '#000000');
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ffffff',
    placement: box(0.45, 0.3, 0.1, 0.4),
  });
}

test('a motion blur smears along its angle and no other way', async ({
  page,
}) => {
  await block(page);
  const right: [number, number] = [0.5625, 0.5];
  const above: [number, number] = [0.5, 0.25];
  const [before] = await colorsAt(page, [right]);
  expect(before).toEqual([0, 0, 0]);
  const { stepId } = (await addLayer(page, 'layer:blur', {
    method: 'motion',
    angle: 0,
    distance: 20,
  })) as { stepId: string };
  const [smeared, still] = await colorsAt(page, [right, above]);
  expect(smeared[0]).toBeGreaterThan(20);
  expect(still).toEqual([0, 0, 0]);
  // Turned upright, it smears up and down instead.
  await setValues(page, stepId, { angle: 90 });
  const [side, up] = await colorsAt(page, [right, above]);
  expect(side).toEqual([0, 0, 0]);
  expect(up[0]).toBeGreaterThan(20);
});

test('spin, zoom, surface and lens blurs each change the picture', async ({
  page,
}) => {
  await block(page);
  const edge: [number, number] = [0.552, 0.32];
  const [before] = await colorsAt(page, [edge]);
  const { stepId } = (await addLayer(page, 'layer:blur', {
    method: 'spin',
    spin: 30,
  })) as { stepId: string };
  for (const values of [
    { method: 'spin', spin: 30 },
    { method: 'zoom', zoom: 40 },
    { method: 'lens', radius: 4, highlights: 50 },
  ]) {
    await setValues(page, stepId, values);
    const [after] = await colorsAt(page, [edge]);
    expect(after, values.method).not.toEqual(before);
  }
  // A surface blur keeps a hard edge where it is.
  await setValues(page, stepId, { method: 'surface', radius: 3, edges: 20 });
  const [inside, outside] = await colorsAt(page, [
    [0.5, 0.5],
    [0.4, 0.5],
  ]);
  expect(inside).toEqual([255, 255, 255]);
  expect(outside).toEqual([0, 0, 0]);
});

test('a lens blur spreads a point through its iris: a triangle points, a ring is hollow', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 200, 200, '#000000');
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ffffff',
    placement: box(0.49, 0.49, 0.02, 0.02),
  });
  // 20 px round: a tenth of the shorter side.
  const { stepId } = (await addLayer(page, 'layer:blur', {
    method: 'lens',
    radius: 10,
    blades: '3',
  })) as { stepId: string };
  const [corner, side] = await colorsAt(page, [
    [0.575, 0.5],
    [0.41, 0.5],
  ]);
  // A corner to the right, a flat side to the left.
  expect(corner[0]).toBeGreaterThan(10);
  expect(side[0]).toBeLessThan(3);
  await setValues(page, stepId, { blades: '0', bokeh: 'plain' });
  const [plain] = await colorsAt(page, [[0.5, 0.5]]);
  await setValues(page, stepId, { blades: '0', bokeh: 'ring' });
  const [hollow, rim] = await colorsAt(page, [
    [0.5, 0.5],
    [0.585, 0.5],
  ]);
  expect(hollow[0]).toBeLessThan(plain[0] / 2);
  expect(rim[0]).toBeGreaterThan(hollow[0] * 2);
});

test('distort bends the middle and leaves the corners', async ({ page }) => {
  await block(page);
  const corner: [number, number] = [0.01, 0.02];
  const side: [number, number] = [0.57, 0.5];
  await addLayer(page, 'layer:distort', { method: 'spherize', amount: 100 });
  const [still, swollen] = await colorsAt(page, [corner, side]);
  expect(still).toEqual([0, 0, 0]);
  // The block swells outward: past its edge is now white.
  expect(swollen[0]).toBeGreaterThan(128);
});

test('stylize solarizes, embosses and finds edges', async ({ page }) => {
  await block(page);
  const middle: [number, number] = [0.5, 0.5];
  const out: [number, number] = [0.2, 0.5];
  const { stepId } = (await addLayer(page, 'layer:stylize', {
    method: 'solarize',
  })) as { stepId: string };
  const [white, black] = await colorsAt(page, [middle, out]);
  expect(white).toEqual([0, 0, 0]);
  expect(black).toEqual([0, 0, 0]);
  await setValues(page, stepId, { method: 'emboss' });
  const [flat] = await colorsAt(page, [out]);
  expect(flat).toEqual([128, 128, 128]);
  await setValues(page, stepId, { method: 'edges' });
  const [blank, edge] = await colorsAt(page, [out, [0.45, 0.5]]);
  expect(blank).toEqual([255, 255, 255]);
  expect(edge[0]).toBeLessThan(128);
});

test('median clears a speck and high pass leaves flat parts gray', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 100, '#808080');
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ffffff',
    placement: box(0.5, 0.5, 0.01, 0.04),
  });
  const speck: [number, number] = [0.505, 0.52];
  const [before] = await colorsAt(page, [speck]);
  expect(before).toEqual([255, 255, 255]);
  const { stepId } = (await addLayer(page, 'layer:median', {
    method: 'median',
    radius: 3,
  })) as { stepId: string };
  const [cleared] = await colorsAt(page, [speck]);
  expect(cleared).toEqual([128, 128, 128]);
  // Maximum grows the speck instead.
  await setValues(page, stepId, { method: 'maximum' });
  const [grown] = await colorsAt(page, [[0.513, 0.52]]);
  expect(grown).toEqual([255, 255, 255]);

  await setValues(page, stepId, { opacity: 0 });
  await addLayer(page, 'layer:high-pass', { radius: 3 });
  const [gray] = await colorsAt(page, [[0.2, 0.5]]);
  expect(gray).toEqual([128, 128, 128]);
});

test('lens correction turns, keystones and constrains the crop', async ({
  page,
}) => {
  await block(page);
  const corner: [number, number] = [0.455, 0.32];
  const middle: [number, number] = [0.5, 0.5];
  const [before] = await colorsAt(page, [corner]);
  expect(before).toEqual([255, 255, 255]);
  const { stepId } = (await addLayer(page, 'layer:lens-correction', {
    rotate: 20,
  })) as { stepId: string };
  const [turned, still] = await colorsAt(page, [corner, middle]);
  expect(turned).toEqual([0, 0, 0]);
  expect(still).toEqual([255, 255, 255]);
  // A strong pincushion fix leaves the corners empty, until constrained.
  await setValues(page, stepId, { rotate: 0, distortion: -100 });
  const edge: [number, number] = [0.001, 0.005];
  const { pixels } = await output(page, [edge]);
  expect(pixels[0][3]).toBe(0);
  await setValues(page, stepId, { constrain: true });
  const { pixels: constrained } = await output(page, [edge]);
  expect(constrained[0][3]).toBe(255);
});

test('clouds, difference clouds, a lens flare and a lamp render', async ({
  page,
}) => {
  await block(page);
  const middle: [number, number] = [0.5, 0.5];
  const dark: [number, number] = [0.1, 0.2];
  const clouds = (await addLayer(page, 'layer:clouds', {})) as {
    stepId: string;
  };
  // Read as the engine holds it: the 8-bit file is dithered (G4), and a
  // cloud and its turned-over self each land on a level of their own.
  const [cloud] = await heldAt(page, [middle]);
  expect(cloud[0]).toBeGreaterThan(0);
  expect(cloud[0]).toBeLessThan(255);
  // Difference clouds: the white block shows the clouds turned over.
  await setValues(page, clouds.stepId, { blend: 'difference' });
  const [over] = await heldAt(page, [middle]);
  expect(over[0]).toBe(255 - cloud[0]);
  await setValues(page, clouds.stepId, { opacity: 0 });

  const flare = (await addLayer(page, 'layer:lens-flare', {
    x: 10,
    y: 20,
  })) as { stepId: string };
  const [glare] = await colorsAt(page, [dark]);
  expect(glare[0]).toBeGreaterThan(200);
  await setValues(page, flare.stepId, { opacity: 0 });

  await addLayer(page, 'layer:lighting', {
    light: 'spot',
    x: 50,
    y: 50,
    toX: 50,
    toY: 50,
    spread: 10,
    ambience: -60,
  });
  const [lit, unlit] = await colorsAt(page, [middle, [0.47, 0.32]]);
  expect(lit[0]).toBe(255);
  expect(unlit[0]).toBeLessThan(200);
});

test('tilt-shift keeps its band sharp and blurs away from it', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 400, '#000000');
  // White stripes 8 px tall: one in the sharp band, one far from it.
  for (const y of [0.49, 0.09]) {
    await addLayer(page, 'layer:shape', {
      shape: 'rect',
      fill: '#ffffff',
      placement: box(0, y, 1, 0.02),
    });
  }
  await addLayer(page, 'layer:blur', {
    method: 'tilt-shift',
    radius: 3,
    focus: 10,
    fade: 10,
    centerY: 50,
  });
  const [inBand, far] = await colorsAt(page, [
    [0.5, 0.48],
    [0.5, 0.08],
  ]);
  expect(inBand).toEqual([0, 0, 0]);
  expect(far[0]).toBeGreaterThan(20);
});

test('displace moves pixels by another photo, offset wraps them round', async ({
  page,
}) => {
  await start(page);
  // The map: red at its brightest, green in the middle (no move down).
  const map = await newCanvas(page, 40, 40, '#ff8080');
  const photo = await newCanvas(page, 400, 100, '#000000');
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ffffff',
    placement: box(0.45, 0, 0.1, 1),
  });
  // 127 × 10 %: each pixel reads 12.7 px to its right; the block moves left.
  const { stepId } = await addLayer(page, 'layer:displace', {
    photos: [map],
    horizontal: 10,
    vertical: 10,
  });
  const [left, right] = await colorsAt(
    page,
    [
      [170 / 400, 0.5],
      [215 / 400, 0.5],
    ],
    photo,
  );
  expect(left).toEqual([255, 255, 255]);
  expect(right).toEqual([0, 0, 0]);
  await setValues(page, stepId as string, { horizontal: 0, vertical: 0 });
  await addLayer(page, 'layer:offset', { horizontal: 50, vertical: 0 });
  const [middle, wrapped] = await colorsAt(
    page,
    [
      [0.5, 0.5],
      [0.98, 0.5],
    ],
    photo,
  );
  expect(middle).toEqual([0, 0, 0]);
  expect(wrapped).toEqual([255, 255, 255]);
});

test('pointillize puts dots on its background, tiles leave gaps', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 200, 200, '#c81414');
  const { stepId } = await addLayer(page, 'layer:pixelate', {
    method: 'pointillize',
    size: 10,
    background: '#ffffff',
  });
  const grid = Array.from({ length: 64 }, (_, i) => [
    ((i % 8) + 0.5) / 8,
    (Math.floor(i / 8) + 0.5) / 8,
  ]) as [number, number][];
  const seen = new Set(
    (await colorsAt(page, grid)).map((color) => color.join(',')),
  );
  expect(seen.has('255,255,255')).toBe(true);
  expect(seen.has('200,20,20')).toBe(true);
  await setValues(page, stepId as string, { method: 'mosaic', size: 0.2 });
  await addLayer(page, 'layer:stylize', {
    method: 'tiles',
    tiles: 5,
    offset: 30,
    gaps: 'background',
    background: '#0000ff',
  });
  const tiled = (await colorsAt(page, grid)).map((color) => color.join(','));
  expect(tiled).toContain('0,0,255');
  expect(tiled).toContain('200,20,20');
});

test('shear bends the middle across, a custom kernel weighs neighbours', async ({
  page,
}) => {
  await block(page);
  // The block (0.45–0.55 across) moved a fifth of the width right in the middle.
  const { stepId } = await addLayer(page, 'layer:shear', {
    top: 0,
    middle: 20,
    bottom: 0,
  });
  const [moved, left] = await colorsAt(page, [
    [0.7, 0.5],
    [0.5, 0.5],
  ]);
  expect(moved).toEqual([255, 255, 255]);
  expect(left).toEqual([0, 0, 0]);
  await setValues(page, stepId as string, { middle: 0 });
  // Nothing weighed, 100 added: gray everywhere.
  await addLayer(page, 'layer:custom', {
    kernel: '0 0 0 0 0 0 0 0 0',
    scale: 1,
    offset: 100,
  });
  expect((await colorsAt(page, [[0.5, 0.5]]))[0]).toEqual([100, 100, 100]);
});

test('the filter gallery stamps in ink on paper and leads stained glass', async ({
  page,
}) => {
  await block(page);
  const { stepId } = await addLayer(page, 'layer:gallery', {
    effect: 'stamp',
    strength: 50,
    ink: '#ff0000',
    paper: '#0000ff',
  });
  // The black ground is inked, the white block is paper.
  const [ground, paper] = await colorsAt(page, [
    [0.2, 0.5],
    [0.5, 0.5],
  ]);
  expect(ground).toEqual([255, 0, 0]);
  expect(paper).toEqual([0, 0, 255]);
  await setValues(page, stepId as string, {
    effect: 'stained-glass',
    size: 8,
    ink: '#00ff00',
  });
  const grid = Array.from({ length: 200 }, (_, i) => [
    ((i % 40) + 0.5) / 40,
    (Math.floor(i / 40) + 0.5) / 5,
  ]) as [number, number][];
  const seen = (await colorsAt(page, grid)).map((color) => color.join(','));
  expect(seen).toContain('0,255,0');
  expect(seen).toContain('0,0,0');
});

test('a field blur blurs by its pins, a path blur follows its path', async ({
  page,
}) => {
  await block(page);
  const edge: [number, number] = [0.445, 0.5];
  const { stepId } = await addLayer(page, 'layer:blur', {
    method: 'field',
    radius: 3,
    pins: [{ x: 0.5, y: 0.5, blur: 0 }],
  });
  expect((await colorsAt(page, [edge]))[0]).toEqual([0, 0, 0]);
  await setValues(page, stepId as string, {
    pins: [{ x: 0.5, y: 0.5, blur: 100 }],
  });
  expect((await colorsAt(page, [edge]))[0][0]).toBeGreaterThan(10);
  // Along a line down: the block runs up and down, not across.
  await setValues(page, stepId as string, {
    method: 'path',
    distance: 20,
    centered: true,
    path: [
      {
        closed: false,
        points: [
          { x: 0.5, y: 0, in: null, out: null },
          { x: 0.5, y: 1, in: null, out: null },
        ],
      },
    ],
  });
  const [above, right] = await colorsAt(page, [
    [0.5, 0.25],
    [0.5625, 0.5],
  ]);
  expect(above[0]).toBeGreaterThan(10);
  expect(right).toEqual([0, 0, 0]);
});

test('extrude raises pyramids of shaded faces and blocks with sides', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 200, 200, '#c81414');
  const { stepId } = await addLayer(page, 'layer:stylize', {
    method: 'extrude',
    extrude: 'pyramids',
    blockSize: 40,
    depth: 60,
  });
  const grid = Array.from({ length: 100 }, (_, i) => [
    ((i % 10) + 0.5) / 10,
    (Math.floor(i / 10) + 0.5) / 10,
  ]) as [number, number][];
  const shades = new Set((await colorsAt(page, grid)).map(([r]) => r));
  expect(shades.size).toBeGreaterThanOrEqual(3);
  await setValues(page, stepId as string, { extrude: 'blocks', solid: true });
  const sides = (await colorsAt(page, grid)).filter(([r]) => r < 190);
  expect(sides.length).toBeGreaterThan(0);
});

test('average, smart blur, despeckle, de-interlace and NTSC colors', async ({
  page,
}) => {
  await block(page);
  const blur = (await addLayer(page, 'layer:blur', {
    method: 'average',
  })) as { stepId: string };
  // One color everywhere, as the engine holds it (the 8-bit file is
  // dithered, G4, so its pixels may sit a level apart).
  const [left, middle] = await heldAt(page, [
    [0.05, 0.5],
    [0.5, 0.5],
  ]);
  expect(left).toEqual(middle);
  expect(left[0]).toBeGreaterThan(5);
  expect(left[0]).toBeLessThan(20);

  // Smart blur's edges only: black inside the block, white round it.
  await setValues(page, blur.stepId, {
    method: 'smart',
    radius: 2,
    smartMode: 'edges',
  });
  const [inside, outside, edge] = await colorsAt(page, [
    [0.5, 0.5],
    [0.2, 0.5],
    [0.4505, 0.5],
  ]);
  expect(inside).toEqual([0, 0, 0]);
  expect(outside).toEqual([0, 0, 0]);
  expect(edge).toEqual([255, 255, 255]);
  await setValues(page, blur.stepId, { opacity: 0 });

  // Despeckle smooths flat parts and keeps the block's edge.
  await addLayer(page, 'layer:median', { method: 'despeckle' });
  const [white, black] = await colorsAt(page, [
    [0.455, 0.5],
    [0.445, 0.5],
  ]);
  expect(white).toEqual([255, 255, 255]);
  expect(black).toEqual([0, 0, 0]);

  // Pure red is too strong for NTSC; it keeps its hue.
  await start(page);
  await newCanvas(page, 100, 100, '#ff0000');
  await addLayer(page, 'layer:ntsc', {});
  const [red] = await colorsAt(page, [[0.5, 0.5]]);
  expect(red[0]).toBeLessThan(255);
  expect(red[0]).toBeGreaterThan(red[1] + 100);

  // Odd lines dropped: a white line on the first row is gone.
  await start(page);
  await newCanvas(page, 100, 100, '#000000');
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ffffff',
    placement: box(0, 0.5, 1, 0.01),
  });
  const [line] = await colorsAt(page, [[0.5, 0.505]]);
  expect(line).toEqual([255, 255, 255]);
  const lines = (await addLayer(page, 'layer:deinterlace', {
    field: 'odd',
    fill: 'duplication',
  })) as { stepId: string };
  const [odd] = await colorsAt(page, [[0.5, 0.505]]);
  expect(odd).toEqual([0, 0, 0]);
  await setValues(page, lines.stepId, { field: 'even' });
  const [kept, copied] = await colorsAt(page, [
    [0.5, 0.505],
    [0.5, 0.515],
  ]);
  expect(kept).toEqual([255, 255, 255]);
  expect(copied).toEqual([255, 255, 255]);
});

test('matting takes a white matte out of a soft layer, and defringes an edge', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 100, 100, 'transparent');
  // Red drawn at half strength over white: pink, half clear.
  const pink = (await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff8080',
    placement: box(0, 0, 1, 1),
  })) as { stepId: string };
  await setValues(page, pink.stepId, { opacity: 50 });
  const matting = (await addLayer(page, 'layer:matting', {
    method: 'white',
  })) as { stepId: string };
  const {
    pixels: [white],
  } = await output(page, [[0.5, 0.5]]);
  expect(white[0]).toBeGreaterThan(250);
  expect(white[1]).toBeLessThan(8);
  expect(Math.abs(white[3] - 128)).toBeLessThanOrEqual(2);

  // Black matte instead: the pink was not mixed with black, so it gets
  // lighter, never darker.
  await setValues(page, matting.stepId, { method: 'black' });
  const {
    pixels: [black],
  } = await output(page, [[0.5, 0.5]]);
  expect(black[1]).toBeGreaterThan(white[1] + 100);

  // Defringe: a green rim round a red square takes the red from inside.
  await start(page);
  await newCanvas(page, 100, 100, 'transparent');
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#00ff00',
    placement: box(0.2, 0.2, 0.6, 0.6),
  });
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff0000',
    placement: box(0.23, 0.23, 0.54, 0.54),
  });
  await addLayer(page, 'layer:matting', { method: 'defringe', width: 4 });
  const [rim, middle] = await colorsAt(page, [
    [0.21, 0.5],
    [0.5, 0.5],
  ]);
  expect(rim[0]).toBeGreaterThan(200);
  expect(rim[1]).toBeLessThan(60);
  expect(middle).toEqual([255, 0, 0]);
});

test('the gallery’s Glowing Edges lights a block’s edges on black, and Chalk & Charcoal draws it', async ({
  page,
}) => {
  await block(page);
  const gallery = (await addLayer(page, 'layer:gallery', {
    effect: 'glowing-edges',
  })) as { stepId: string };
  const [middle, edge, away] = await colorsAt(page, [
    [0.5, 0.5],
    [0.45, 0.5],
    [0.1, 0.5],
  ]);
  expect(Math.max(...middle)).toBeLessThan(40);
  expect(Math.max(...away)).toBeLessThan(40);
  expect(Math.min(...edge)).toBeGreaterThan(120);

  // Chalk on the white block, charcoal on the black round it.
  await setValues(page, gallery.stepId, { effect: 'chalk-charcoal' });
  const [chalk, charcoal] = await colorsAt(page, [
    [0.5, 0.5],
    [0.1, 0.5],
  ]);
  expect(chalk[0]).toBeGreaterThan(charcoal[0] + 60);
});

test('Guided Upright stands a leaning line up along the guide drawn on it', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 300, 300, '#000000');
  // A thin white bar, leaning.
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ffffff',
    placement: { ...box(0.49, 0.15, 0.02, 0.7), rotation: 6 },
  });
  /** Across each row, where the bar is brightest (0–1). */
  const barAt = async (rows: number[]) => {
    const xs = Array.from({ length: 121 }, (_, i) => 0.3 + (i / 120) * 0.4);
    const colors = await colorsAt(
      page,
      rows.flatMap((y) => xs.map((x): [number, number] => [x, y])),
    );
    return rows.map((_, r) => {
      const row = colors.slice(r * xs.length, (r + 1) * xs.length);
      let best = 0;
      row.forEach((color, i) => {
        if (color[0] > row[best][0]) best = i;
      });
      return xs[best];
    });
  };
  const [top, bottom] = await barAt([0.3, 0.7]);
  expect(Math.abs(top - bottom)).toBeGreaterThan(0.02);
  await addLayer(page, 'layer:lens-correction', {
    upright: 'guided',
    guides: [
      {
        points: [top, 0.3, bottom, 0.7],
        size: 1,
        erase: false,
        color: null,
        soft: null,
      },
    ],
  });
  const [upper, lower] = await barAt([0.3, 0.7]);
  expect(Math.abs(upper - lower)).toBeLessThan(0.008);
});

test('an SVG filter runs its primitives on the picture: a dilate grows the block', async ({
  page,
}) => {
  await block(page);
  const [near, far] = [
    [0.4375, 0.5],
    [0.4, 0.5],
  ] as [number, number][];
  expect(await colorsAt(page, [near])).toEqual([[0, 0, 0]]);
  await addLayer(page, 'layer:svg-filter', {
    filter: '<feMorphology operator="dilate" radius="10"/>',
  });
  // 10 px round the block, and no further.
  expect(await colorsAt(page, [near, far])).toEqual([
    [255, 255, 255],
    [0, 0, 0],
  ]);
});
