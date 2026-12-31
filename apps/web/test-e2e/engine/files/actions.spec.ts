import type { Page } from '@playwright/test';

import { expect, test } from '../../fixtures';
import {
  addLayer,
  box,
  call,
  colorsAt,
  near,
  newCanvas,
  openImage,
  output,
  photoOf,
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

/** A change of one command: only what is said. */
const COMMAND = {
  on: null,
  values: null,
  anew: null,
  to: null,
  remove: null,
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

/** Two fields that meet along a line leaning by `degrees`, as a photo held crooked has its horizon. */
async function leaning(page: Page, name: string, degrees: number) {
  const data = await page.evaluate(async (degrees) => {
    const canvas = new OffscreenCanvas(900, 600);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('no canvas');
    context.fillStyle = '#9fc4e8';
    context.fillRect(0, 0, 900, 600);
    context.translate(450, 300);
    context.rotate((degrees * Math.PI) / 180);
    context.fillStyle = '#2d4a2a';
    context.fillRect(-900, 0, 1800, 900);
    const blob = await canvas.convertToBlob();
    return [...new Uint8Array(await blob.arrayBuffer())];
  }, degrees);
  return openImage(page, {
    name,
    mimeType: 'image/png',
    buffer: Buffer.from(data),
  });
}

/** How far a photo is turned, as the agent reads it. */
async function turnOf(page: Page, photoId: string) {
  const { canvas = [] } = (await photoOf(page, photoId, 'layers')) as {
    canvas?: { toolId: string; values: Record<string, unknown> }[];
  };
  const turn = canvas.find(({ toolId }) => toolId === 'layer:transform');
  return Number(turn?.values.angle ?? 0);
}

test('what an action asked of its photo is asked of the others; what is missing there is told', async ({
  page,
}) => {
  await start(page);
  const first = await leaning(page, 'first.png', 3);
  const title = await addLayer(
    page,
    'layer:text',
    { text: 'Mine' },
    null,
    first,
  );
  await call(page, 'actions', {
    ...NONE,
    photoId: first,
    action: 'record',
    name: 'Level',
  });
  await call(page, 'straighten', { photoId: first, by: 'level' });
  await setValues(page, title.stepId as string, { text: 'Yours' }, null, first);
  const kept = await call(page, 'actions', { ...NONE, action: 'stop' });
  expect(kept.commands).toHaveLength(2);
  const second = await leaning(page, 'second.png', -5);
  const third = await newCanvas(page, 200, 100, '#ffffff', 'Third');
  const played = await call(page, 'actions', {
    ...NONE,
    action: 'play',
    id: 'Level',
    on: [second, third],
  });
  const [one, two] = played.photos as Record<string, unknown>[];
  expect(one).toMatchObject({ photoId: second, changed: true });
  expect(one.skipped).toMatchObject([{ why: 'missing' }]);
  // Nothing on it says which way is up.
  expect(two).toMatchObject({ photoId: third, changed: false });
  const turned = await turnOf(page, first);
  expect(turned).toBeCloseTo(-3, 0);
  expect(await turnOf(page, second)).toBeCloseTo(5, 0);

  // Asked to be as it was on the first.
  await call(page, 'actions', {
    ...NONE,
    action: 'change',
    id: 'Level',
    command: { ...COMMAND, index: 0, anew: false },
  });
  const fourth = await leaning(page, 'fourth.png', 2);
  await call(page, 'actions', {
    ...NONE,
    action: 'play',
    id: 'Level',
    on: [fourth],
  });
  expect(await turnOf(page, fourth)).toBe(turned);
});

test('a crop and what stands on it take the same shares of a photo of another shape', async ({
  page,
}) => {
  await start(page);
  const first = await newCanvas(page, 400, 200, '#ffffff', 'Wide');
  await call(page, 'actions', {
    ...NONE,
    photoId: first,
    action: 'record',
    name: 'Card',
  });
  await addLayer(page, 'layer:crop', {
    area: { x: 0.25, y: 0, width: 0.5, height: 1 },
  });
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff0000',
    placement: box(0, 0.5, 1, 0.5),
  });
  await call(page, 'actions', { ...NONE, action: 'stop' });
  const second = await newCanvas(page, 200, 600, '#ffffff', 'Tall');
  await call(page, 'actions', {
    ...NONE,
    action: 'play',
    id: 'Card',
    on: [second],
  });
  const picture = await output(page, [], second);
  expect(picture).toMatchObject({ width: 100, height: 600 });
  const [above, under] = await colorsAt(
    page,
    [
      [0.5, 0.25],
      [0.5, 0.75],
    ],
    second,
  );
  expect(near(above, [255, 255, 255])).toBe(true);
  expect(near(under, [255, 0, 0])).toBe(true);
});
