import type { Page } from '@playwright/test';

import { expect, stubPaper, test } from '../../fixtures';
import {
  addLayer,
  box,
  call,
  colorsAt,
  near,
  newCanvas,
  photoOf,
  setValues,
  start,
} from '../agent';

/*
 * Illustrator's freehand tools as an agent draws with them: the Pencil,
 * the Curvature tool, the Path Eraser and Join tool, the Shaper, the Blob Brush and the Eraser on shapes, all as paths or
 * shapes. paper.js is served from node_modules (`stubPaper`).
 */

const line = (from: [number, number], to: [number, number], count = 30) =>
  Array.from({ length: count }, (_, i) => [
    from[0] + ((to[0] - from[0]) * i) / (count - 1),
    from[1] + ((to[1] - from[1]) * i) / (count - 1),
  ]).flat();

const draw = (
  page: Page,
  vector:
    | 'pencil'
    | 'curvature'
    | 'magnetic'
    | 'shaper'
    | 'blob'
    | 'erase'
    | 'path_erase'
    | 'join',
  strokes: {
    points: number[];
    size: number;
    color?: string;
    pressure?: number[];
  }[],
) =>
  call(page, 'paint', {
    photoId: null,
    stepId: null,
    layerId: null,
    brush: null,
    vector,
    strokes: strokes.map((stroke) => ({
      erase: null,
      pressure: null,
      color: null,
      ...stroke,
    })),
  });

const RED = [255, 0, 0];
const WHITE = [255, 255, 255];

test('the path eraser cuts a gap in a line, and the join tool closes it again', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 200, '#ffffff');
  await draw(page, 'curvature', [
    { points: [0.1, 0.5, 0.9, 0.5], size: 4, color: '#000000' },
  ]);
  const look = () =>
    colorsAt(page, [
      [0.5, 0.5],
      [0.3, 0.5],
    ]);
  const [middle, side] = await look();
  expect(middle[0]).toBeLessThan(40);
  expect(side[0]).toBeLessThan(40);

  await draw(page, 'path_erase', [{ points: [0.5, 0.2, 0.5, 0.8], size: 10 }]);
  const [gap, kept] = await look();
  expect(near(gap, WHITE, 4), `${gap}`).toBe(true);
  expect(kept[0]).toBeLessThan(40);

  const { stepId } = await draw(page, 'join', [
    { points: [0.47, 0.5, 0.53, 0.5], size: 10 },
  ]);
  expect(stepId).toBeTruthy();
  const [joined] = await look();
  expect(joined[0], `${joined}`).toBeLessThan(40);
  const photo = JSON.stringify(await photoOf(page, null, 'layers'));
  expect(photo.match(/layer:path/g)).toHaveLength(1);
});

test('the curvature tool draws a round path through four points clicked round a circle', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 400, '#ffffff');
  const round = [0, 1, 2, 3, 0].flatMap((k) => [
    0.5 + 0.3 * Math.cos((k * Math.PI) / 2),
    0.5 + 0.3 * Math.sin((k * Math.PI) / 2),
  ]);
  const { stepId } = await draw(page, 'curvature', [
    { points: round, size: 2, color: '#000000' },
  ]);
  expect(stepId).toBeTruthy();
  const diagonal = 0.3 * Math.SQRT1_2;
  const [onCircle, onSquare, middle] = await colorsAt(page, [
    [0.5 + diagonal, 0.5 + diagonal],
    // Where straight lines between the clicks would pass.
    [0.65, 0.65],
    [0.5, 0.5],
  ]);
  expect(onCircle[0], `${onCircle}`).toBeLessThan(40);
  expect(near(onSquare, WHITE, 4), `${onSquare}`).toBe(true);
  expect(near(middle, WHITE, 4), `${middle}`).toBe(true);
});

test('blobs join into one red shape; the eraser cuts it; a pencil line draws', async ({
  page,
}) => {
  await stubPaper(page);
  await start(page);
  await newCanvas(page, 400, 200, '#ffffff');
  await draw(page, 'blob', [
    { points: line([0.1, 0.5], [0.9, 0.5]), size: 10, color: '#ff0000' },
    { points: line([0.5, 0.1], [0.5, 0.9]), size: 10, color: '#ff0000' },
  ]);
  const paths = () =>
    photoOf(page, null, 'layers').then((photo) =>
      JSON.stringify(photo).match(/layer:path/g),
    );
  expect(await paths()).toHaveLength(1);
  const [across, down, empty] = await colorsAt(page, [
    [0.2, 0.5],
    [0.5, 0.2],
    [0.2, 0.2],
  ]);
  expect(near(across, RED, 4), `${across}`).toBe(true);
  expect(near(down, RED, 4), `${down}`).toBe(true);
  expect(near(empty, WHITE, 4), `${empty}`).toBe(true);

  // A cut through the horizontal bar.
  await draw(page, 'erase', [
    { points: line([0.3, 0.2], [0.3, 0.8]), size: 10 },
  ]);
  const [cut, kept] = await colorsAt(page, [
    [0.3, 0.5],
    [0.2, 0.5],
  ]);
  expect(near(cut, WHITE, 4), `${cut}`).toBe(true);
  expect(near(kept, RED, 4), `${kept}`).toBe(true);

  // A pencil line across the top, thick enough to read.
  await draw(page, 'pencil', [
    { points: line([0.1, 0.15], [0.9, 0.15]), size: 4, color: '#0000ff' },
  ]);
  const [blue] = await colorsAt(page, [[0.7, 0.15]]);
  expect(near(blue, [0, 0, 255], 8), `${blue}`).toBe(true);
});

test('the shaper makes a rough circle a circle and a rough box a box, true', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 200, '#ffffff');
  // A circle 120 px across, drawn by a wobbling hand, ending where it began.
  const circle = Array.from({ length: 60 }, (_, i) => {
    const a = (i / 59) * Math.PI * 2;
    const r = 60 + (i % 3) - 1;
    return [0.5 + (Math.cos(a) * r) / 400, 0.5 + (Math.sin(a) * r) / 200];
  }).flat();
  await draw(page, 'shaper', [{ points: circle, size: 3, color: '#0000ff' }]);
  const layers = await photoOf(page, null, 'layers');
  expect(JSON.stringify(layers)).toContain('"ellipse"');
  // The ring true round its middle: blue on it, white within and without.
  const [top, right, middle, corner] = await colorsAt(page, [
    [0.5, 0.2],
    [0.65, 0.5],
    [0.5, 0.5],
    [0.05, 0.05],
  ]);
  expect(near(top, [0, 0, 255], 40), `${top}`).toBe(true);
  expect(near(right, [0, 0, 255], 40), `${right}`).toBe(true);
  expect(near(middle, WHITE, 4), `${middle}`).toBe(true);
  expect(near(corner, WHITE, 4), `${corner}`).toBe(true);

  // A box drawn by hand round the left: a rectangle, level.
  const box = [
    [0.05, 0.1],
    [0.3, 0.12],
    [0.3, 0.9],
    [0.06, 0.88],
    [0.05, 0.1],
  ];
  const rough = box
    .slice(1)
    .flatMap((to, i) =>
      line(box[i] as [number, number], to as [number, number], 15),
    );
  await draw(page, 'shaper', [{ points: rough, size: 3, color: '#ff0000' }]);
  const now = JSON.stringify(await photoOf(page, null, 'layers'));
  // A rectangle is a shape's default: its summary says it.
  expect(now).toContain('"summary":"Rectangle"');
  expect(now.match(/layer:shape/g)).toHaveLength(2);
});

test('a scribble with the shaper punches out where shapes overlap, and merges what it crosses', async ({
  page,
}) => {
  await stubPaper(page);
  await start(page);
  await newCanvas(page, 400, 200, '#ffffff');
  // Red at 40–160 × 20–140 px, blue at 100–220 × 60–180: they overlap at 100–160 × 60–140.
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff0000',
    placement: box(0.1, 0.1, 0.3, 0.6),
  });
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#0000ff',
    placement: box(0.25, 0.3, 0.3, 0.6),
  });
  /** Back and forth between x `left` and `right` px, from y `top` to `bottom`. */
  const scribble = (left: number, right: number, top: number, bottom: number) =>
    Array.from({ length: 13 }, (_, i) => [
      (i % 2 ? right : left) / 400,
      (top + ((bottom - top) * i) / 12) / 200,
    ]).flat();
  const BLUE = [0, 0, 255];
  await draw(page, 'shaper', [
    { points: scribble(110, 150, 70, 130), size: 1, color: '#000000' },
  ]);
  const [hole, red, blue] = await colorsAt(page, [
    [130 / 400, 100 / 200],
    [60 / 400, 40 / 200],
    [200 / 400, 160 / 200],
  ]);
  expect(near(hole, WHITE, 4), `${hole}`).toBe(true);
  expect(near(red, RED, 4), `${red}`).toBe(true);
  expect(near(blue, BLUE, 4), `${blue}`).toBe(true);
  expect(JSON.stringify(await photoOf(page, null, 'layers'))).not.toContain(
    'layer:shape',
  );

  // From the blue across the hole into the red: one, blue.
  await draw(page, 'shaper', [
    { points: scribble(180, 60, 150, 40), size: 1, color: '#000000' },
  ]);
  const [was, still] = await colorsAt(page, [
    [60 / 400, 40 / 200],
    [130 / 400, 100 / 200],
  ]);
  expect(near(was, BLUE, 4), `${was}`).toBe(true);
  expect(near(still, WHITE, 4), `${still}`).toBe(true);
  expect(
    JSON.stringify(await photoOf(page, null, 'layers')).match(/layer:path/g),
  ).toHaveLength(1);
});

test('a pencil line keeps its pressure: a calligraphic brush thin where light, wide where hard', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 200, '#ffffff');
  const points = line([0.1, 0.5], [0.9, 0.5], 40);
  const { stepId } = await draw(page, 'pencil', [
    {
      points,
      size: 8,
      color: '#000000',
      pressure: Array.from({ length: 40 }, (_, i) => i / 39),
    },
  ]);
  // An upright nib 16 px tall, its size from none to twice by pressure.
  await setValues(page, stepId as string, {
    brushType: 'calligraphic',
    brushAngle: 90,
    brushRoundness: 20,
    brushSizeVary: 100,
    brushSizeBy: 'pressure',
  });
  const [light, hard, middle] = await colorsAt(page, [
    [0.15, 0.56],
    [0.85, 0.56],
    [0.5, 0.5],
  ]);
  expect(near(light, WHITE, 8), `${light}`).toBe(true);
  expect(hard[0], `${hard}`).toBeLessThan(60);
  expect(middle[0], `${middle}`).toBeLessThan(60);
  // At random instead: the same width both ends, seeded.
  await setValues(page, stepId as string, {
    brushSizeVary: 0,
    brushSizeBy: 'random',
  });
  const [even] = await colorsAt(page, [[0.15, 0.52]]);
  expect(even[0], `${even}`).toBeLessThan(60);
});

test('the magnetic pen draws a path along a square’s edges from clicks near its corners', async ({
  page,
}) => {
  await stubPaper(page);
  await start(page);
  await newCanvas(page, 400, 400, '#ffffff');
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#000000',
    placement: box(0.25, 0.25, 0.5, 0.5),
  });
  // Clicked a little off each corner, ending where it began: closed.
  const { stepId } = await draw(page, 'magnetic', [
    {
      points: [0.22, 0.27, 0.77, 0.23, 0.72, 0.78, 0.26, 0.73, 0.22, 0.27],
      size: 1,
      color: '#ff0000',
    },
  ]);
  expect(stepId).toBeTruthy();
  const [onEdge, offEdge] = await colorsAt(page, [
    // The square's left edge, where the line between the clicks misses it.
    [0.251, 0.5],
    [0.235, 0.5],
  ]);
  expect(near(onEdge, RED, 60), `${onEdge}`).toBe(true);
  expect(near(offEdge, WHITE, 4), `${offEdge}`).toBe(true);
});
