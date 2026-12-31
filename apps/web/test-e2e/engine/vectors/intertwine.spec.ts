import { expect, stubPaper, test } from '../../fixtures';
import { addLayer, call, colorsAt, newCanvas, start, undo } from '../agent';

/*
 * Illustrator's Intertwine, as an agent does it: two rings crossing twice,
 * the red one under. At one crossing it comes in front, and only there,
 * so the rings link; again there, it goes back.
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

test('links two rings at one crossing, and unlinks them there again', async ({
  page,
}) => {
  await stubPaper(page);
  await start(page);
  await newCanvas(page, 400, 200, '#ffffff');
  const red = await ring(page, 0.3, '#ff0000');
  const blue = await ring(page, 0.5, '#0000ff');
  // Where they cross, at the top and at the bottom.
  const CROSSINGS: [number, number][] = [
    [0.4, 0.154],
    [0.4, 0.846],
  ];
  expect(await colorsAt(page, CROSSINGS)).toEqual([BLUE, BLUE]);

  const intertwine = () =>
    call(page, 'shape_builder', {
      photoId: null,
      ids: [red.stepId, blue.stepId],
      merge: null,
      erase: null,
      knife: null,
      intertwine: CROSSINGS[0],
    });
  expect(await intertwine()).toMatchObject({ did: 'Intertwine' });
  expect(await colorsAt(page, CROSSINGS)).toEqual([RED, BLUE]);

  // The red ring changed, its copy in front follows it.
  await call(page, 'set_values', {
    photoId: null,
    stepId: red.stepId,
    values: { stroke: '#00ff00' },
    props: null,
  });
  expect(await colorsAt(page, CROSSINGS)).toEqual([[0, 255, 0], BLUE]);
  await undo(page);

  await intertwine();
  expect(await colorsAt(page, CROSSINGS)).toEqual([BLUE, BLUE]);
});
