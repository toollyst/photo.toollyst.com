import { callTool, expect, test } from '../fixtures';
import {
  addLayer,
  box,
  call,
  colorsAt,
  near,
  newCanvas,
  photoOf,
  refused,
  setValues,
  start,
  watchVideo,
} from './agent';

/* How a photo was made, as a video (docs/build/items/N-29.md). */

const WHITE = [255, 255, 255];
const RED = [255, 0, 0];
const BLUE = [0, 0, 255];

const ASKED = {
  photoId: null,
  seconds: 6,
  follow: null,
  short: null,
  quality: 100,
  save: null,
};

async function made(page: Parameters<typeof call>[0], more = {}) {
  const result = await callTool(
    page,
    'work_video',
    { ...ASKED, ...more },
    'ask',
  );
  if (result.isError) throw new Error(result.text);
  const [file] = result.content as unknown as {
    resource: { blob: string };
  }[];
  return {
    about: JSON.parse(result.text) as {
      edits: number;
      seconds: number;
      name: string;
      note?: string;
    },
    base64: file.resource.blob,
  };
}

test('a stroke is drawn, a shape moves, and it ends on the photo as it is', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 200, '#ffffff');
  expect(await refused(page, 'work_video', ASKED)).toContain(
    'Nothing was done',
  );
  const { stepId } = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff0000',
    placement: box(0.05, 0.1, 0.2, 0.3),
  });
  await call(page, 'paint', {
    photoId: null,
    stepId: null,
    layerId: null,
    brush: null,
    strokes: [
      {
        points: [0.1, 0.8, 0.3, 0.8, 0.5, 0.8, 0.7, 0.8, 0.9, 0.8],
        size: 20,
        color: '#0000ff',
        erase: null,
        pressure: null,
      },
    ],
  });
  await setValues(page, stepId as string, {
    placement: box(0.75, 0.1, 0.2, 0.3),
  });
  const before = await photoOf(page, null, 'layers');

  const { about, base64 } = await made(page);
  expect(about).toMatchObject({ edits: 3, seconds: 6 });
  expect(about.note).toBeUndefined();
  // The photo is as it was.
  expect(await photoOf(page, null, 'layers')).toEqual(before);

  const points: [number, number][] = [
    [0.15, 0.25],
    [0.2, 0.8],
    [0.8, 0.8],
    [0.5, 0.25],
    [0.85, 0.25],
  ];
  // It stays 0.3 s as it began; each edit has 1.6 s, the first 0.7 on its way.
  const watched = await watchVideo(
    page,
    base64,
    [0.1, 1.5, 1.9 + 0.35, 3.5 + 0.35, 5.9],
    points,
  );
  // A browser that can't play its own H.264 back: the file is only read.
  if (!watched) return;
  expect([watched.width, watched.height]).toEqual([400, 200]);
  expect(watched.duration).toBeCloseTo(6, 1);
  const [began, added, drawing, moving, ended] = watched.pixels;
  for (const color of began) expect(near(color, WHITE, 12)).toBe(true);
  expect(near(added[0], RED, 40)).toBe(true);
  expect(near(added[1], WHITE, 12)).toBe(true);
  // Half of the stroke.
  expect(near(drawing[1], BLUE, 60)).toBe(true);
  expect(near(drawing[2], WHITE, 12)).toBe(true);
  // Half way across.
  expect(near(moving[3], RED, 60)).toBe(true);
  expect(near(moving[0], WHITE, 12)).toBe(true);
  expect(near(moving[4], WHITE, 12)).toBe(true);
  const now = await colorsAt(page, points);
  ended.forEach((color, i) => {
    expect(near(color, now[i], 40), `${color} for ${now[i]}`).toBe(true);
  });
});

test('followed, it comes closer to a small edit, and is all of the photo again at the end', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 200, '#ffffff');
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff0000',
    placement: box(0.9, 0.8, 0.1, 0.2),
  });
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#0000ff',
    placement: box(0.9, 0, 0.1, 0.2),
  });
  const { base64 } = await made(page, { follow: true });
  // Twice as large in its corner: red as far in as 0.8 and 0.6.
  const watched = await watchVideo(
    page,
    base64,
    [2.4, 5.9],
    [
      [0.84, 0.66],
      [0.95, 0.9],
    ],
  );
  if (!watched) return;
  const [close, ended] = watched.pixels;
  expect(near(close[0], RED, 40)).toBe(true);
  expect(near(ended[0], WHITE, 12)).toBe(true);
  expect(near(ended[1], RED, 40)).toBe(true);
});
