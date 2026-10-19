import { expect, test } from '../fixtures';
import {
  addLayer,
  box,
  call,
  colorsAt,
  exported,
  near,
  newCanvas,
  setValues,
  start,
} from './agent';

/*
 * Layer comps as an agent uses them (comps): versions of one design kept
 * by name, brought back, and saved a file each (Layer Comps to Files)
 * without changing the photo.
 */

const NONE = { photoId: null, id: null, name: null, comment: null, uses: null };

test('two versions of a design, switched and saved a file each', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 200, 100, '#ffffff');
  const shape = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff0000',
    placement: box(0, 0, 0.5, 1),
  });
  const red = await call(page, 'comps', {
    ...NONE,
    action: 'save',
    name: 'Left',
  });
  await setValues(page, shape.stepId as string, {
    placement: box(0.5, 0, 0.5, 1),
    opacity: 50,
  });
  const right = await call(page, 'comps', {
    ...NONE,
    action: 'save',
    name: 'Right',
  });
  const points: [number, number][] = [
    [0.25, 0.5],
    [0.75, 0.5],
  ];
  const [, half] = await colorsAt(page, points);
  expect(near(half, [255, 128, 128], 4)).toBe(true);

  await call(page, 'comps', { ...NONE, action: 'apply', id: red.id });
  const [left, empty] = await colorsAt(page, points);
  expect(near(left, [255, 0, 0])).toBe(true);
  expect(near(empty, [255, 255, 255])).toBe(true);

  // A file each, the photo as it was.
  const zip = await exported(page, { format: 'comps' });
  expect(zip.mimeType).toBe('application/zip');
  const names = zip.bytes.toString('latin1');
  expect(names).toContain('-01-Left.png');
  expect(names).toContain('-02-Right.png');
  expect(near((await colorsAt(page, points))[0], [255, 0, 0])).toBe(true);
  expect(right.id).toEqual(expect.any(String));
});
