import { expect, test } from '../fixtures';
import { addLayer, box, colorsAt, newCanvas, start } from './agent';

/*
 * Red eye: the round red spots inside the frame turn to dark pupils; a red
 * scarf outside it, and wide red patches, stay as they are.
 */

test('red eye darkens red pupils inside its frame and leaves red outside it', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 300, '#dcaa8c');
  for (const x of [0.3, 0.6]) {
    await addLayer(page, 'layer:shape', {
      shape: 'ellipse',
      fill: '#c81e23',
      placement: box(x, 0.3, 0.05, 0.0667),
    });
  }
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#d2141e',
    placement: box(0, 0.85, 1, 0.15),
  });
  await addLayer(page, 'layer:red-eye', {
    area: { x: 0.2, y: 0.2, width: 0.6, height: 0.3 },
  });
  const [pupil, other, scarf] = await colorsAt(page, [
    [0.325, 0.333],
    [0.625, 0.333],
    [0.5, 0.92],
  ]);
  for (const eye of [pupil, other]) {
    expect(eye[0]).toBeLessThan(60);
    expect(Math.abs(eye[0] - eye[1])).toBeLessThan(25);
  }
  expect(scarf[0]).toBeGreaterThan(190);
  expect(scarf[1]).toBeLessThan(40);
});
