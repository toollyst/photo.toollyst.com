import { expect, test } from '../../fixtures';
import {
  addLayer,
  box,
  type Color,
  colorsAt,
  decode,
  exported,
  newCanvas,
  setValues,
  start,
} from '../agent';

/*
 * Illustrator's graph tools: a graph layer draws a table of numbers as
 * columns, bars, lines, areas, a scatter, pies or a radar. Its words are
 * outlines from its font's files (stood in for by `outlineFonts`: letters
 * and digits only, so these sheets use no other signs), so an SVG keeps
 * the whole graph as paths.
 */

const RED = '#ff0000';
const BLUE = '#0000ff';

/** What a pixel is: red, blue, or neither. */
const kindOf = ([r, g, b]: Color) =>
  r > 200 && g < 60 && b < 60
    ? 'red'
    : b > 200 && r < 60 && g < 60
      ? 'blue'
      : '';

/** The colors met going across the picture at height `y`, each run once. */
async function across(page: Parameters<typeof colorsAt>[0], y: number) {
  const points = Array.from(
    { length: 120 },
    (_, i) => [(i + 0.5) / 120, y] as [number, number],
  );
  const runs: string[] = [];
  for (const kind of (await colorsAt(page, points)).map(kindOf)) {
    if (kind && runs.at(-1) !== kind) runs.push(kind);
  }
  return runs;
}

/** A graph filling a 400 × 300 white canvas, words and lines left out. */
async function plainGraph(
  page: Parameters<typeof start>[0],
  values: Record<string, unknown>,
) {
  await start(page);
  await newCanvas(page, 400, 300, '#ffffff');
  return addLayer(page, 'layer:graph', {
    placement: box(0, 0, 1, 1),
    colors: `${RED} ${BLUE}`,
    legend: 'none',
    labels: false,
    grid: false,
    ...values,
  });
}

test('columns stand side by side, each as tall as its number', async ({
  page,
}) => {
  const { stepId } = await plainGraph(page, {
    data: ',A,B\nx,40,20\ny,10,30',
  });
  expect(stepId).toEqual(expect.any(String));
  // Low down every column shows, A then B in each category.
  expect(await across(page, 0.9)).toEqual(['red', 'blue', 'red', 'blue']);
  // Near the top only x's A (40, the axis's top) reaches.
  expect(await across(page, 0.12)).toEqual(['red']);
  // At three quarters of the way up, y's B (30) is there too.
  expect(await across(page, 0.3)).toEqual(['red', 'blue']);

  // As bars, the categories run down and the numbers across.
  await setValues(page, stepId as string, { graph: 'bar' });
  const [xA, yB] = await colorsAt(page, [
    [0.9, 0.1],
    [0.7, 0.85],
  ]);
  expect(kindOf(xA)).toBe('red');
  expect(kindOf(yB)).toBe('blue');
});

test('stacked columns pile a category up', async ({ page }) => {
  await plainGraph(page, {
    graph: 'stacked-column',
    data: ',A,B\nx,20,20\ny,10,10',
  });
  // x reaches the axis's top (40): blue over red.
  const column = Array.from(
    { length: 30 },
    (_, i) => [0.3, 0.05 + i * 0.03] as [number, number],
  );
  const runs: string[] = [];
  for (const kind of (await colorsAt(page, column)).map(kindOf)) {
    if (kind && runs.at(-1) !== kind) runs.push(kind);
  }
  expect(runs).toEqual(['blue', 'red']);
});

test('a pie cuts its wedges clockwise from the top, by share', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 300, 300, '#ffffff');
  await addLayer(page, 'layer:graph', {
    graph: 'pie',
    data: ',A,B\nx,1,3',
    placement: box(0, 0, 1, 1),
    colors: `${RED} ${BLUE}`,
    legend: 'none',
    labels: false,
  });
  const [topRight, bottomLeft, topLeft, corner] = await colorsAt(page, [
    [0.65, 0.35],
    [0.35, 0.65],
    [0.35, 0.35],
    [0.02, 0.02],
  ]);
  expect(kindOf(topRight)).toBe('red');
  expect(kindOf(bottomLeft)).toBe('blue');
  expect(kindOf(topLeft)).toBe('blue');
  expect(corner).toEqual([255, 255, 255]);
});

test('a graph with its words goes into an SVG as paths, as the canvas draws it', async ({
  page,
  outlineFonts,
}) => {
  await start(page);
  await newCanvas(page, 400, 300, '#ffffff');
  await addLayer(page, 'layer:graph', {
    data: ',North,South\nQa,40,20\nQb,10,30',
    placement: box(0, 0, 1, 1),
    colors: `${RED} ${BLUE}`,
    legend: 'top',
    values: true,
  });
  const svg = await exported(page, { format: 'svg' });
  expect(svg.mimeType).toBe('image/svg+xml');
  const markup = svg.bytes.toString('utf8');
  // The words' outlines came from the font's files: no picture of them.
  expect(outlineFonts.length).toBeGreaterThan(0);
  expect(markup).not.toContain('<image ');
  // Columns, axes, legend swatches and the words: many paths.
  expect(markup.match(/<path /g)?.length ?? 0).toBeGreaterThan(10);
  expect(markup.toLowerCase()).toContain(RED);
  expect(markup.toLowerCase()).toContain(BLUE);
  // The SVG and the picture agree where the columns are.
  const points: [number, number][] = [
    [0.19, 0.9],
    [0.38, 0.9],
    [0.66, 0.9],
    [0.845, 0.9],
  ];
  const painted = (await colorsAt(page, points)).map(kindOf);
  expect(painted).toEqual(['red', 'blue', 'red', 'blue']);
  expect((await decode(page, svg, points)).pixels.map(kindOf)).toEqual(painted);
});

test('words on a dark wedge are written in white, in the SVG too', async ({
  page,
  outlineFonts,
}) => {
  await start(page);
  await newCanvas(page, 300, 300, '#ffffff');
  await addLayer(page, 'layer:graph', {
    graph: 'pie',
    data: ',Navy,Sand\nx,3,1',
    placement: box(0, 0, 1, 1),
    colors: '#14203a #e8d9c4',
    textColor: '#2a1a12',
    legend: 'none',
    labels: false,
    wedgeNames: true,
  });
  const markup = (await exported(page, { format: 'svg' })).bytes
    .toString('utf8')
    .toLowerCase();
  expect(outlineFonts.length).toBeGreaterThan(0);
  // Navy's name in white on its wedge, Sand's in the text color.
  expect(markup).toContain('#ffffff');
  expect(markup).toContain('#2a1a12');
});

test('in a font of the device, an SVG has the graph as a picture', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 300, '#ffffff');
  await addLayer(page, 'layer:graph', {
    data: ',A\nx,5\ny,8',
    placement: box(0, 0, 1, 1),
    font: 'sans',
  });
  const markup = (await exported(page, { format: 'svg' })).bytes.toString(
    'utf8',
  );
  expect(markup).toContain('<image ');
});

test('a line runs through its points, and a radar closes its line', async ({
  page,
}) => {
  const { stepId } = await plainGraph(page, {
    graph: 'line',
    data: ',A\na,10\nb,10\nc,10',
    colors: RED,
    lineWidth: 2,
  });
  // A flat line at 10 of an axis to 10: along the top of the plot.
  expect(await across(page, 0.03)).toEqual(['red']);
  expect(await across(page, 0.5)).toEqual([]);

  await setValues(page, stepId as string, {
    graph: 'radar',
    data: ',A\na,10\nb,10\nc,10\nd,10',
  });
  // A square on its point: across the middle it is crossed twice.
  expect(await across(page, 0.5)).toEqual(['red']);
  const [middle] = await colorsAt(page, [[0.5, 0.5]]);
  expect(kindOf(middle)).toBe('');
});
