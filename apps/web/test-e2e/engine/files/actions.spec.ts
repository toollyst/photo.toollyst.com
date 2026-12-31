import { expect, test } from '../../fixtures';
import {
  addLayer,
  box,
  call,
  colorsAt,
  near,
  newCanvas,
  setValues,
  start,
  undo,
} from '../agent';

/*
 * Photoshop's Actions and Batch as an agent uses them (actions): edits
 * recorded from a photo's undo steps (an edit undone drops out), kept on
 * the device after a reload, and played on other photos, each one edit.
 * Checked on the finished pictures.
 */

const NONE = {
  photoId: null,
  id: null,
  name: null,
  count: null,
  on: null,
  command: null,
};

test('edits recorded on one photo play on others, after a reload', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 200, 100, '#ffffff', 'First');
  await call(page, 'actions', { ...NONE, action: 'record', name: 'Red band' });
  const band = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#000000',
    placement: box(0, 0, 0.5, 1),
  });
  await setValues(page, band.stepId as string, { fill: '#ff0000' });
  // A slip, undone: not part of the action.
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#0000ff',
    placement: box(0.5, 0, 0.5, 1),
  });
  await undo(page);
  const kept = await call(page, 'actions', { ...NONE, action: 'stop' });
  expect(kept.commands).toHaveLength(2);

  await start(page);
  const second = await newCanvas(page, 200, 100, '#ffffff', 'Second');
  const third = await newCanvas(page, 200, 100, '#00ff00', 'Third');
  const played = await call(page, 'actions', {
    ...NONE,
    action: 'play',
    id: 'Red band',
    on: [second, third],
  });
  expect(played.photos).toMatchObject([
    { photoId: second, changed: true },
    { photoId: third, changed: true },
  ]);
  const points: [number, number][] = [
    [0.25, 0.5],
    [0.75, 0.5],
  ];
  const [secondLeft, secondRight] = await colorsAt(page, points, second);
  expect(near(secondLeft, [255, 0, 0])).toBe(true);
  expect(near(secondRight, [255, 255, 255])).toBe(true);
  const [thirdLeft, thirdRight] = await colorsAt(page, points, third);
  expect(near(thirdLeft, [255, 0, 0])).toBe(true);
  expect(near(thirdRight, [0, 255, 0])).toBe(true);

  // Each photo took it as one edit: one undo takes it all away.
  await undo(page, third);
  const [back] = await colorsAt(page, points, third);
  expect(near(back, [0, 255, 0])).toBe(true);
});
