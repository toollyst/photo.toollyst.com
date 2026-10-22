import { expect, test } from '../fixtures';
import { addLayer, box, call, colorsAt, newCanvas, start } from './agent';

/*
 * The brush engine, as Photoshop's Brush Settings paint: a pencil's hard
 * line, low flow building up over a second pass, a dotted line from wide
 * spacing, paint behind what is there, the eraser, and the mixer brush
 * smearing the wet paint under it.
 */

const stroke = (
  points: number[],
  size = 4,
  color = '#ff0000',
  erase: boolean | null = null,
) => ({ points, size, color, erase, pressure: null });

const paint = (
  page: Parameters<typeof start>[0],
  strokes: ReturnType<typeof stroke>[],
  brush: Record<string, unknown> | null,
  stepId: string | null = null,
) =>
  call(page, 'paint', {
    photoId: null,
    stepId,
    layerId: null,
    brush,
    strokes,
  });

test('a pencil, low flow building up, and dots from wide spacing', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 200, '#ffffff');
  const pencil = await paint(page, [stroke([0.1, 0.2, 0.9, 0.2])], {
    aliased: true,
  });
  const [line, beside] = await colorsAt(page, [
    [0.5, 0.2],
    [0.5, 0.3],
  ]);
  expect(line).toEqual([255, 0, 0]);
  expect(beside).toEqual([255, 255, 255]);

  // One pass of 20% flow at wide spacing is light; a second builds it up.
  const airbrush = { flow: 20, spacing: 100, hardness: 100 };
  await paint(
    page,
    [stroke([0.1, 0.5, 0.9, 0.5], 6, '#0000ff')],
    airbrush,
    pencil.stepId as string,
  );
  const [once] = await colorsAt(page, [[0.5, 0.5]]);
  expect(once[0]).toBeGreaterThan(150);
  await paint(
    page,
    [stroke([0.1, 0.5, 0.9, 0.5], 6, '#0000ff')],
    { ...airbrush, spacing: 5 },
    pencil.stepId as string,
  );
  const [built] = await colorsAt(page, [[0.5, 0.5]]);
  expect(built[0]).toBeLessThan(once[0] - 60);

  // Spacing past the tip lays dots with white between.
  await paint(
    page,
    [stroke([0.1, 0.8, 0.9, 0.8], 4, '#000000')],
    { spacing: 300 },
    pencil.stepId as string,
  );
  const row = await colorsAt(
    page,
    Array.from({ length: 60 }, (_, k): [number, number] => [
      0.1 + (k / 60) * 0.8,
      0.8,
    ]),
  );
  expect(row.some(([r]) => r < 40)).toBe(true);
  expect(row.some(([r]) => r > 240)).toBe(true);
});

test('paint behind what is there, and erase it', async ({ page }) => {
  await start(page);
  await newCanvas(page, 400, 200, '#ffffff');
  const red = await paint(page, [stroke([0.1, 0.5, 0.9, 0.5], 10)], {});
  const stepId = red.stepId as string;
  await paint(
    page,
    [stroke([0.5, 0.1, 0.5, 0.9], 10, '#0000ff')],
    { blend: 'behind' },
    stepId,
  );
  const [crossing, below] = await colorsAt(page, [
    [0.5, 0.5],
    [0.5, 0.15],
  ]);
  expect(crossing).toEqual([255, 0, 0]);
  expect(below).toEqual([0, 0, 255]);
  await paint(
    page,
    [stroke([0.3, 0.3, 0.7, 0.7], 30, '#000000', true)],
    {},
    stepId,
  );
  const [erased] = await colorsAt(page, [[0.5, 0.5]]);
  expect(erased).toEqual([255, 255, 255]);
});

test('the mixer brush drags the paint under it, and runs dry', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 200, '#ffffff');
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff0000',
    placement: box(0, 0, 0.5, 1),
  });
  // All canvas, nothing loaded: red dragged out over the white.
  const smear = { mixer: true, wet: 100, load: 0, mix: 100, sampleAll: true };
  const smeared = await paint(
    page,
    [stroke([0.3, 0.3, 0.7, 0.3], 10, '#00ff00')],
    smear,
  );
  // Reading only its own layer, it has nothing to pick up.
  await paint(
    page,
    [stroke([0.3, 0.7, 0.7, 0.7], 10, '#00ff00')],
    { ...smear, sampleAll: false },
    smeared.stepId as string,
  );
  const [dragged, far, alone] = await colorsAt(page, [
    [0.53, 0.3],
    [0.75, 0.3],
    [0.53, 0.7],
  ]);
  expect(dragged[0]).toBeGreaterThan(200);
  expect(dragged[1]).toBeLessThan(200);
  expect(far).toEqual([255, 255, 255]);
  expect(alone).toEqual([255, 255, 255]);

  // A dry brush lightly loaded: solid where it starts, gone by the end.
  await paint(
    page,
    [stroke([0.55, 0.9, 0.95, 0.9], 4, '#0000ff')],
    { mixer: true, wet: 0, load: 10 },
    smeared.stepId as string,
  );
  const [begin, end] = await colorsAt(page, [
    [0.555, 0.9],
    [0.945, 0.9],
  ]);
  expect(begin[2] - begin[0]).toBeGreaterThan(150);
  expect(end[0]).toBeGreaterThan(220);
});

test('a brush defined from a bar paints the bar, and a dual brush cuts into a line', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 200, '#ffffff');
  const bar = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#000000',
    placement: box(0.1, 0.1, 0.3, 0.05),
  });
  const made = await call(page, 'swatches', {
    photoId: null,
    kind: 'brush',
    action: 'set',
    id: null,
    name: 'Bar',
    swatch: null,
    style: null,
    brush: { spacing: 25 },
    to: { layers: [bar.stepId] },
  });
  expect(made.id).toEqual(expect.any(String));
  await call(page, 'set_hidden', {
    photoId: null,
    id: bar.stepId,
    hidden: true,
  });
  // One dab, 40 px long: paint along the bar, none above or below it.
  await paint(page, [stroke([0.5, 0.5], 20, '#000000')], { preset: 'Bar' });
  const [middle, along, below] = await colorsAt(page, [
    [0.5, 0.5],
    [0.5 + 15 / 400, 0.5],
    [0.5, 0.5 + 10 / 200],
  ]);
  expect(middle[0]).toBeLessThan(40);
  expect(along[0]).toBeLessThan(40);
  expect(below).toEqual([255, 255, 255]);

  // A dual brush's small scattered marks leave gaps in a solid line.
  await paint(page, [stroke([0.1, 0.85, 0.9, 0.85], 6, '#0000ff')], {
    dual: true,
    dualSize: 15,
    dualSpacing: 200,
    dualScatter: 150,
  });
  const line = await colorsAt(
    page,
    Array.from({ length: 50 }, (_, k): [number, number] => [
      0.2 + (k / 50) * 0.6,
      0.85,
    ]),
  );
  expect(line.some(([r]) => r > 200)).toBe(true);
  expect(line.some(([r]) => r < 60)).toBe(true);
});

test('a pattern’s texture cuts the paint, in its mode, and noise speckles a soft edge', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 200, '#ffffff');
  const row = (y: number) =>
    colorsAt(
      page,
      Array.from({ length: 80 }, (_, k): [number, number] => [
        0.15 + (k / 80) * 0.3,
        y,
      ]),
    );
  // A checker as the texture: the paint is gone in its dark squares.
  const striped = await paint(page, [stroke([0.1, 0.3, 0.9, 0.3], 10)], {
    hardness: 100,
    texture: 'checker',
    textureScale: 5,
    textureDepth: 100,
    textureMode: 'subtract',
  });
  const cut = await row(0.3);
  expect(cut.some(([, g]) => g > 240)).toBe(true);
  expect(cut.some(([, g]) => g < 20)).toBe(true);
  // Inverted, the paint is where the gaps were.
  await call(page, 'remove', { photoId: null, id: striped.stepId });
  await paint(page, [stroke([0.1, 0.3, 0.9, 0.3], 10)], {
    hardness: 100,
    texture: 'checker',
    textureScale: 5,
    textureDepth: 100,
    textureMode: 'subtract',
    textureInvert: true,
  });
  const flipped = await row(0.3);
  const painted = (colors: number[][]) => colors.map(([, g]) => g < 128);
  expect(
    painted(flipped).filter((on, k) => on === painted(cut)[k]).length,
  ).toBeLessThan(20);

  // A soft tip with noise (dabs far apart, one at the middle): its edge
  // is speckled, no half paint there.
  await paint(page, [stroke([0.1, 0.75, 0.9, 0.75], 20, '#000000')], {
    hardness: 0,
    spacing: 400,
    noise: true,
  });
  const edge = await colorsAt(
    page,
    Array.from({ length: 30 }, (_, k): [number, number] => [
      0.5 + (k % 10) / 400,
      0.75 - 0.06 - Math.floor(k / 10) / 200,
    ]),
  );
  expect(edge.some(([r]) => r < 40)).toBe(true);
  expect(edge.some(([r]) => r > 215)).toBe(true);
});

test('paint symmetry paints each stroke again across the axes', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 200, '#ffffff');
  const pencil = await paint(page, [stroke([0.1, 0.25, 0.3, 0.25])], {
    aliased: true,
  });
  const corners: [number, number][] = [
    [0.2, 0.25],
    [0.8, 0.25],
    [0.2, 0.75],
    [0.8, 0.75],
  ];
  const RED = [255, 0, 0];
  const WHITE = [255, 255, 255];
  expect(await colorsAt(page, corners)).toEqual([RED, WHITE, WHITE, WHITE]);
  await call(page, 'set_values', {
    photoId: null,
    stepId: pencil.stepId,
    values: { symmetry: 'dual' },
    props: null,
  });
  expect(await colorsAt(page, corners)).toEqual([RED, RED, RED, RED]);
  // A stroke painted later is mirrored too; the center moved, so are all.
  await paint(
    page,
    [stroke([0.45, 0.1, 0.45, 0.2])],
    { aliased: true },
    pencil.stepId as string,
  );
  await call(page, 'set_values', {
    photoId: null,
    stepId: pencil.stepId,
    values: { symmetry: 'vertical', symmetryX: 40 },
    props: null,
  });
  // Across x = 160: the first stroke (40–120) to 200–280, the second (180) to 140.
  expect(
    await colorsAt(page, [
      [0.6, 0.25],
      [0.8, 0.25],
      [0.35, 0.15],
      [0.2, 0.75],
    ]),
  ).toEqual([RED, WHITE, RED, WHITE]);
});

test('paint symmetry mirrors across a circle, a wave and parallel lines', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 200, 200, '#ffffff');
  // 20–30 px right of the middle, inside a circle of radius 50.
  const pencil = await paint(page, [stroke([0.6, 0.5, 0.65, 0.5])], {
    aliased: true,
  });
  await call(page, 'set_values', {
    photoId: null,
    stepId: pencil.stepId,
    values: { symmetry: 'circle', symmetrySize: 25 },
    props: null,
  });
  const RED = [255, 0, 0];
  const WHITE = [255, 255, 255];
  // Mirrored to 70–80 px out: outside the circle, nothing on it.
  expect(
    await colorsAt(page, [
      [0.625, 0.5],
      [0.875, 0.5],
      [0.75, 0.5],
      [0.375, 0.5],
    ]),
  ).toEqual([RED, RED, WHITE, WHITE]);
  // A wave 80 px long and 20 px high down the middle (Vertical's, wavy):
  // its crest at (80, 120); a stroke 10 px left of it comes back 10 px
  // right of it.
  await call(page, 'set_values', {
    photoId: null,
    stepId: pencil.stepId,
    values: {
      symmetry: 'wavy',
      symmetrySize: 40,
      strokes: [stroke([0.34, 0.6, 0.36, 0.6])],
    },
    props: null,
  });
  expect(
    await colorsAt(page, [
      [0.35, 0.6],
      [0.45, 0.6],
      [0.4, 0.6],
    ]),
  ).toEqual([RED, RED, WHITE]);
  // Parallel lines 40 px apart, at 80 and 120: the middle band's stroke
  // into the band on each side.
  await call(page, 'set_values', {
    photoId: null,
    stepId: pencil.stepId,
    values: {
      symmetry: 'parallel',
      symmetrySize: 20,
      strokes: [stroke([0.45, 0.25, 0.47, 0.25])],
    },
    props: null,
  });
  expect(
    await colorsAt(page, [
      [0.46, 0.25],
      [0.34, 0.25],
      [0.74, 0.25],
      [0.54, 0.25],
    ]),
  ).toEqual([RED, RED, RED, WHITE]);
});

test('an auto-masked stroke stops at a color edge, as a mask and as paint', async ({
  page,
}) => {
  await start(page);
  // Blue on the left, red from the middle.
  await newCanvas(page, 200, 100, '#3060c0');
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff0000',
    placement: box(0.5, 0, 0.5, 1),
  });
  // Black & white through a brush along the blue that reaches over the edge.
  const gray = await addLayer(page, 'layer:black-white');
  const reach = (autoMask: number | null) =>
    call(page, 'set_values', {
      photoId: null,
      stepId: gray.stepId,
      values: {
        mask: 'brush',
        maskFeather: 0,
        maskStrokes: [
          {
            points: [0.1, 0.5, 0.45, 0.5],
            size: 30,
            erase: null,
            color: null,
            soft: null,
            autoMask,
          },
        ],
      },
      props: null,
    });
  const points: [number, number][] = [
    [0.3, 0.5],
    // Just past the edge, well inside the brush's reach (90 + 15 px).
    [0.505, 0.5],
  ];
  const grayed = ([r, g, b]: number[]) =>
    Math.max(r, g, b) - Math.min(r, g, b) < 8;
  await reach(null);
  let [blue, red] = await colorsAt(page, points);
  expect(grayed(blue) && grayed(red)).toBe(true);
  // Lightroom's Auto Mask: the red past the edge is left as it is.
  await reach(25);
  [blue, red] = await colorsAt(page, points);
  expect(grayed(blue)).toBe(true);
  expect(red).toEqual([255, 0, 0]);

  // Paint the same way, on top: green stops at the edge too.
  await call(page, 'remove', { photoId: null, id: gray.stepId });
  await call(page, 'paint', {
    photoId: null,
    stepId: null,
    layerId: null,
    brush: null,
    strokes: [
      {
        points: [0.1, 0.5, 0.45, 0.5],
        size: 30,
        color: '#00ff00',
        erase: null,
        pressure: null,
        autoMask: 25,
      },
    ],
  });
  expect(await colorsAt(page, points)).toEqual([
    [0, 255, 0],
    [255, 0, 0],
  ]);
});

test('a contiguous auto-masked stroke keeps to what joins its path, not a like color past an edge', async ({
  page,
}) => {
  await start(page);
  // Blue, crossed by a red stripe at 100–110 px, blue again past it.
  await newCanvas(page, 200, 100, '#3060c0');
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff0000',
    placement: box(0.5, 0, 0.05, 1),
  });
  // Green up to 90 px, a 60 px brush reaching over the stripe to the blue.
  const paint = (contiguous: boolean | null) =>
    call(page, 'paint', {
      photoId: null,
      stepId: null,
      layerId: null,
      brush: null,
      strokes: [
        {
          points: [0.1, 0.5, 0.45, 0.5],
          size: 60,
          color: '#00ff00',
          erase: null,
          pressure: null,
          autoMask: 25,
          contiguous,
        },
      ],
    });
  const points: [number, number][] = [
    [0.3, 0.5],
    [0.525, 0.5],
    // Past the stripe, inside the brush.
    [0.56, 0.5],
  ];
  await paint(null);
  const [near, stripe, past] = await colorsAt(page, points);
  expect(near).toEqual([0, 255, 0]);
  expect(stripe).toEqual([255, 0, 0]);
  expect(past[1]).toBeGreaterThan(past[2]);
  // Photoshop's Limits: Contiguous: the blue past the stripe is left.
  await call(page, 'undo', { photoId: null, redo: false });
  await paint(true);
  expect(await colorsAt(page, points)).toEqual([
    [0, 255, 0],
    [255, 0, 0],
    [48, 96, 192],
  ]);
});
