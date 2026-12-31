import { expect, test } from '../../fixtures';
import { addLayer, box, colorsAt, newCanvas, start } from '../agent';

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

test('pet eye fills a green eye-shine dark and puts a catchlight back', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 300, '#785032');
  for (const x of [0.3, 0.6]) {
    await addLayer(page, 'layer:shape', {
      shape: 'ellipse',
      fill: '#8cffa0',
      placement: box(x, 0.3, 0.05, 0.0667),
    });
  }
  await addLayer(page, 'layer:red-eye', {
    type: 'pet',
    darken: 80,
    area: { x: 0.2, y: 0.2, width: 0.6, height: 0.3 },
  });
  // 20 × 20 px pupils at (130, 100) and (250, 100).
  const [pupil, other, light, fur] = await colorsAt(page, [
    [0.335, 0.345],
    [0.635, 0.345],
    [(130 - 0.35 * 10.5) / 400, (100 - 0.35 * 10.5) / 300],
    [0.45, 0.333],
  ]);
  for (const eye of [pupil, other]) {
    expect(Math.max(...eye), `${eye}`).toBeLessThan(40);
  }
  expect(Math.min(...light), `${light}`).toBeGreaterThan(150);
  expect(fur).toEqual([120, 80, 50]);
});
