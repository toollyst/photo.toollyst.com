import { expect, test } from '../../fixtures';
import {
  addLayer,
  box,
  type Color,
  call,
  colorsAt,
  exported,
  newCanvas,
  type Point,
  setValues,
  start,
  undo,
} from '../agent';

/*
 * Illustrator's symbol sets, as an agent sprays them (paint with
 * `symbols`): copies of a hidden layer laid along a stroke, a set whose
 * copies stay values; change the symbol and every copy follows; the
 * stainer tints the copies under its brush, light kept; the set is vectors
 * in an SVG.
 */

const red = ([r, g, b]: Color) => r > 200 && g < 70 && b < 70;
const green = ([r, g, b]: Color) => g > 100 && r < 70 && b < 70;
const blue = ([r, g, b]: Color) => b > 200 && r < 80 && g < 80;
const white = ([r, g, b]: Color) => r > 230 && g > 230 && b > 230;

/** A stroke across the canvas at half its height. */
const across = (size: number) => ({
  points: Array.from({ length: 30 }, (_, i) => [
    0.1 + (0.8 * i) / 29,
    0.5,
  ]).flat(),
  size,
  color: null,
  erase: null,
  pressure: null,
});

const options = {
  of: null,
  density: null,
  symbolSize: null,
  intensity: null,
  reverse: null,
  color: null,
};

/** Points along the stroke's line, 0.2–0.8 across. */
const onLine: Point[] = Array.from({ length: 13 }, (_, i) => [
  0.2 + i * 0.05,
  0.5,
]);

test('sprays a symbol set that follows its symbol, stains it and exports vectors', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 400);
  const { stepId: symbol, layerId } = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff0000',
    strokeWidth: 0,
    placement: box(0, 0, 0.05, 0.05),
  });
  await call(page, 'set_hidden', { photoId: null, id: layerId, hidden: true });

  const set = await call(page, 'paint', {
    photoId: null,
    stepId: null,
    layerId: null,
    brush: null,
    symbols: {
      ...options,
      action: 'spray',
      of: symbol,
      density: 6,
      symbolSize: 8,
    },
    strokes: [across(10)],
  });
  const along = await colorsAt(page, onLine);
  expect(along.filter(red).length).toBeGreaterThan(onLine.length * 0.7);
  const [far] = await colorsAt(page, [[0.5, 0.15]]);
  expect(white(far)).toBe(true);

  // Every copy is the symbol: change it and they all change.
  await setValues(page, symbol as string, { fill: '#00aa00' });
  expect((await colorsAt(page, onLine)).filter(green).length).toBeGreaterThan(
    onLine.length * 0.7,
  );
  await undo(page);

  // The stainer tints them blue under its brush, more each pass; one undo.
  await call(page, 'paint', {
    photoId: null,
    stepId: set.stepId,
    layerId: null,
    brush: null,
    symbols: { ...options, action: 'stain', color: '#0000ff', intensity: 10 },
    strokes: [across(30), across(30)],
  });
  const stained = await colorsAt(page, onLine);
  expect(stained.filter(blue).length).toBeGreaterThan(onLine.length * 0.7);
  await undo(page);
  expect((await colorsAt(page, onLine)).filter(red).length).toBeGreaterThan(
    onLine.length * 0.7,
  );

  // Copies of a shape are shapes in an SVG.
  const svg = await exported(page, { format: 'svg' });
  const markup = svg.bytes.toString('utf8');
  expect(markup.match(/<path/g)?.length ?? 0).toBeGreaterThan(10);
  expect(markup).not.toContain('<image');
});
