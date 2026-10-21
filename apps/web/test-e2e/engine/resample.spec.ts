import { expect, test } from '../fixtures';
import {
  addLayer,
  box,
  colorsAt,
  exported,
  near,
  newCanvas,
  openImage,
  setValues,
  start,
} from './agent';

/*
 * Photoshop's Image Size resampling, as an agent picks it on a Resize
 * layer: a black and white edge made four times as large keeps its step
 * with Nearest Neighbor, and is graded between with Bilinear and with
 * Automatic (Preserve Details when enlarging).
 */

const BLACK = [0, 0, 0];
const WHITE = [255, 255, 255];

test('nearest neighbor keeps the edge hard, bilinear and automatic grade it', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 20, 20, '#ffffff');
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#000000',
    placement: box(0, 0, 0.5, 1),
  });
  // Opened as a photo: layers draw after the canvas's size, the photo before.
  const edge = await exported(page);
  await openImage(page, {
    name: 'edge.png',
    mimeType: edge.mimeType,
    buffer: edge.bytes,
  });
  const { stepId } = await addLayer(page, 'layer:resize', {
    mode: 'scale',
    scale: 400,
    smoothing: 'nearest',
  });
  const across: [number, number][] = [
    [0.49, 0.5],
    [0.5, 0.5],
  ];
  const [left, right] = await colorsAt(page, across);
  expect(near(left, BLACK, 4), `${left}`).toBe(true);
  expect(near(right, WHITE, 4), `${right}`).toBe(true);

  for (const smoothing of ['bilinear', 'automatic']) {
    await setValues(page, stepId as string, { smoothing });
    const [, between] = await colorsAt(page, across);
    expect(between[0], `${smoothing} ${between}`).toBeGreaterThan(40);
    expect(between[0], `${smoothing} ${between}`).toBeLessThan(230);
  }
});
