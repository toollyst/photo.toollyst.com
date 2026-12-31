import { expect, stubPaper, test } from '../../fixtures';
import { addLayer, call, colorsAt, newCanvas, start, undo } from '../agent';

/*
 * Two rings linked, as an agent does it: they cross twice, the red one
 * under. Within a line round one crossing it comes in front, and only there.
 */

const RED = [255, 0, 0];
const BLUE = [0, 0, 255];

/** A ring 160 px across with a stroke 8 px wide and no fill, centered at `x`. */
const ring = (page: Parameters<typeof addLayer>[0], x: number, color: string) =>
  addLayer(page, 'layer:shape', {
    shape: 'ellipse',
    fill: 'transparent',
    stroke: color,
    strokeWidth: 4,
    placement: { x: x - 0.2, y: 0.1, width: 0.4, height: 0.8, rotation: 0 },
  });

test('links two rings at the crossing a line goes round, the part in front following its ring', async ({
  page,
}) => {
  await stubPaper(page);
  await start(page);
  await newCanvas(page, 400, 200, '#ffffff');
  const red = await ring(page, 0.3, '#ff0000');
  await ring(page, 0.5, '#0000ff');
  // Where they cross, at the top and at the bottom.
  const CROSSINGS: [number, number][] = [
    [0.4, 0.154],
    [0.4, 0.846],
  ];
  expect(await colorsAt(page, CROSSINGS)).toEqual([BLUE, BLUE]);

  const made = await call(page, 'shape_builder', {
    photoId: null,
    ids: [red.stepId],
    merge: null,
    erase: null,
    knife: null,
    intertwine: [0.3, 0.05, 0.5, 0.05, 0.5, 0.3, 0.3, 0.3],
  });
  expect(made).toMatchObject({ did: 'Part in front' });
  expect(await colorsAt(page, CROSSINGS)).toEqual([RED, BLUE]);

  // The red ring changed, its copy in front follows it.
  await call(page, 'set_values', {
    photoId: null,
    stepId: red.stepId,
    values: { stroke: '#00ff00' },
    props: null,
  });
  expect(await colorsAt(page, CROSSINGS)).toEqual([[0, 255, 0], BLUE]);

  // It is a layer: gone, the rings are as they were.
  await undo(page);
  await undo(page);
  expect(await colorsAt(page, CROSSINGS)).toEqual([BLUE, BLUE]);
});
