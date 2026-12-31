import { expect, test } from '../../fixtures';
import {
  addLayer,
  box,
  call,
  colorsAt,
  newCanvas,
  start,
  undo,
} from '../agent';

/*
 * Photoshop's frames, as an agent does it: an ellipse becomes a frame an
 * open photo fills, shown only inside it, and the photo moves inside the
 * frame on its own.
 */

test('a photo fills a frame, inside it only, and moves within it', async ({
  page,
}) => {
  await start(page);
  const red = await newCanvas(page, 100, 100, '#ff0000', 'red');
  await newCanvas(page, 200, 100, '#ffffff', 'poster');
  // An ellipse across the middle half.
  const { stepId } = await addLayer(page, 'layer:shape', {
    shape: 'ellipse',
    fill: '#00ff00',
    placement: box(0.25, 0.1, 0.5, 0.8),
  });
  const framed = await call(page, 'layer', {
    photoId: null,
    id: stepId as string,
    action: 'frame',
    with: [red],
    name: null,
  });
  expect(framed).toMatchObject({ did: 'Convert to frame', frameId: stepId });
  const [fill] = framed.fills as string[];

  // Red in the ellipse; its box's corner and beside it stay white, and the
  // hidden ellipse's green shows nowhere.
  const POINTS: [number, number][] = [
    [0.5, 0.5],
    [0.27, 0.13],
    [0.9, 0.5],
    [0.35, 0.5],
  ];
  const [middle, corner, beside, left] = await colorsAt(page, POINTS);
  expect(middle).toEqual([255, 0, 0]);
  expect(corner).toEqual([255, 255, 255]);
  expect(beside).toEqual([255, 255, 255]);
  expect(left).toEqual([255, 0, 0]);

  // The photo moved right inside the frame: the frame's left part empties,
  // and nothing shows outside the frame.
  await call(page, 'transform', {
    photoId: null,
    ids: [fill],
    to: null,
    by: [0.2, 0],
    scale: null,
    rotate: null,
  });
  const [, , besideNow, leftNow] = await colorsAt(page, POINTS);
  expect(leftNow).toEqual([255, 255, 255]);
  expect(besideNow).toEqual([255, 255, 255]);

  await undo(page);
  await undo(page);
  const [whole] = await colorsAt(page, POINTS);
  // The ellipse back as it was, green.
  expect(whole).toEqual([0, 255, 0]);
});
