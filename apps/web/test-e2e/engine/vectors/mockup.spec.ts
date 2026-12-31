import { ON, openToLay, SIZE } from '../../design/mockup';
import { expect, stubAgPsd, test } from '../../fixtures';
import {
  addLayer,
  box,
  call,
  colorsAt,
  decode,
  type Exported,
  exported,
  near,
  newCanvas,
  openImage,
  pasteFile,
  photoOf,
  photos,
  setValues,
  start,
  undo,
} from '../agent';

/*
 * Illustrator's Mockup: a layer's art put on something in the photo at
 * four corners, multiplied with what is under it and moved by its folds
 * (a Displace reading the picture under it). The parts are checked in the
 * doc's and engine's Vitest; here the worker draws them together.
 */

/** A white canvas, its left half gray, and a small red label at its left. */
async function scene(page: Parameters<typeof start>[0]) {
  await start(page);
  await newCanvas(page, 400, 200, '#ffffff');
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#808080',
    placement: box(0, 0, 0.5, 1),
  });
  const art = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff0000',
    placement: box(0.05, 0.1, 0.1, 0.2),
  });
  return art.layerId as string;
}

const mockup = (page: Parameters<typeof start>[0], id: string, strength = 0) =>
  call(page, 'reshape', {
    photoId: null,
    ids: [id],
    flip: null,
    skew: null,
    // 120–280 px across, 60–140 down: over the gray and the white.
    corners: [0.3, 0.3, 0.7, 0.3, 0.7, 0.7, 0.3, 0.7],
    warp: null,
    plane: null,
    mockup: { strength },
  });

test('a mockup puts the art on its corners, shaded by what is under it', async ({
  page,
}) => {
  const art = await scene(page);
  const made = await mockup(page, art);
  expect(made.layerId).toBeTruthy();
  const [left, gone, onGray, onWhite] = await colorsAt(page, [
    [0.1, 0.2],
    [0.2, 0.5],
    [0.4, 0.5],
    [0.6, 0.5],
  ]);
  // Gone from where it was; gray beside it.
  expect(left).toEqual([128, 128, 128]);
  expect(gone).toEqual([128, 128, 128]);
  // Multiplied: darker on the gray, its own red on the white.
  expect(onGray[0]).toBeGreaterThan(115);
  expect(onGray[0]).toBeLessThan(140);
  expect(onGray[1]).toBeLessThan(10);
  expect(onWhite).toEqual([255, 0, 0]);
});

test('a mockup’s folds move the art by how the picture under differs from its average', async ({
  page,
}) => {
  const art = await scene(page);
  await mockup(page, art);
  const flat = await colorsAt(page, [
    [0.33, 0.5],
    [0.68, 0.5],
  ]);
  expect(flat[0][1]).toBeLessThan(10);
  expect(flat[1]).toEqual([255, 0, 0]);
  await undo(page);
  await mockup(page, art, 40);
  // The gray half is darker than the average: the art there reads to its
  // left, so its left edge comes in; the white half reads to its right,
  // so its right edge comes in too. What they leave shows what is under.
  const [leftEdge, rightEdge, middle] = await colorsAt(page, [
    [0.33, 0.5],
    [0.68, 0.5],
    [0.55, 0.5],
  ]);
  expect(leftEdge).toEqual([128, 128, 128]);
  expect(rightEdge).toEqual([255, 255, 255]);
  expect(middle).toEqual([255, 0, 0]);
});

test('the agent lays it on a thing by a place on it, slides it, and takes it off', async ({
  page,
}) => {
  const { art } = await openToLay(page);
  const at = ([x, y]: readonly [number, number]) => [x / SIZE[0], y / SIZE[1]];
  const reshape = (id: string, mockup: object) =>
    call(page, 'reshape', {
      photoId: null,
      ids: [id],
      flip: null,
      skew: null,
      corners: null,
      warp: null,
      plane: null,
      mockup,
    });
  const { layerId } = await reshape(art, { at: at(ON.can) });
  type Laid = { laid: { face: number[]; u: number; size: number } };
  const laid = async () => ((await photoOf(page, null, art)) as Laid).laid;
  expect((await laid()).face).toHaveLength(12);
  const [can] = await colorsAt(page, [at(ON.can) as [number, number]]);
  expect(near(can, [225, 0, 0], 12)).toBe(true);

  await reshape(String(layerId), { u: 0.7, size: 0.2 });
  expect(await laid()).toMatchObject({ u: 0.7, size: 0.2 });
  // Its middle is off it now; to the right, before the can turns away, it is.
  const [middle, right] = await colorsAt(page, [
    at(ON.can) as [number, number],
    [(160 + 80 * Math.sin(0.2 * Math.PI)) / SIZE[0], ON.can[1] / SIZE[1]],
  ]);
  expect(near(middle, [225, 215, 200], 2)).toBe(true);
  expect(near(right, [225, 0, 0], 12)).toBe(true);

  await reshape(art, { off: true });
  expect(await laid()).toBeUndefined();
  const [was] = await colorsAt(page, [[0.79, 0.08]]);
  expect(was).toEqual([255, 0, 0]);
});

test('a picture and words laid together stay a picture and words, changed where they lie', async ({
  page,
}) => {
  const { art } = await openToLay(page);
  const [{ photoId: shelf }] = await photos(page);
  await newCanvas(page, 100, 60, '#00a040', 'green');
  const green = (await photos(page)).find(({ name }) =>
    name.startsWith('green'),
  )?.photoId;
  await call(page, 'show', { what: 'photo', photoId: shelf });
  const on = (toolId: string, values: object) =>
    call(page, 'add_layer', { photoId: shelf, toolId, values, layerId: art });
  await on('layer:image', {
    photos: [green],
    placement: box(0.75, 0.16, 0.08, 0.1),
  });
  const words = await on('layer:text', {
    text: 'MINT',
    color: '#0000ff',
    position: 'free',
    placement: box(0.74, 0.3, 0.1, 0.06),
  });
  const { layerId } = await call(page, 'reshape', {
    photoId: shelf,
    ids: [art],
    flip: null,
    skew: null,
    corners: null,
    warp: null,
    plane: null,
    mockup: { at: [ON.box[0] / SIZE[0], ON.box[1] / SIZE[1]] },
  });
  expect(layerId).toBeTruthy();
  // Each of its colors, lit up on the dark, on the box and nowhere else.
  const places = Array.from({ length: 60 * 40 }, (_, i): [number, number] => [
    ((i % 60) + 0.5) / 60,
    (Math.floor(i / 60) + 0.5) / 40,
  ]);
  const seen = async () => colorsAt(page, places, shelf);
  const were = await seen();
  const shows = (colors: number[][], is: (color: number[]) => boolean) =>
    places.filter((_, i) => is(colors[i]));
  const onBox = ([x, y]: [number, number]) =>
    x > 0.59 && x < 0.94 && y > 0.29 && y < 0.71;
  const red = shows(were, ([r, g, b]) => r > 200 && g < 60 && b < 70);
  const mint = shows(were, ([r, g, b]) => g > 150 && r < 60 && b < 130);
  for (const found of [red, mint]) {
    expect(found.length).toBeGreaterThan(3);
    expect(found.every(onBox)).toBe(true);
  }
  // Other words, there.
  await setValues(page, String(words.stepId), { text: 'M' }, null, shelf);
  const now = await seen();
  const other = places.filter((_, i) => !near(now[i], were[i]));
  expect(other.length).toBeGreaterThan(3);
  expect(other.every(onBox)).toBe(true);
});

test('a mockup opens again from a project still laid on it, and looks the same in a Photoshop file', async ({
  page,
}) => {
  await stubAgPsd(page);
  const { art } = await openToLay(page);
  const [{ photoId }] = await photos(page);
  const at = ([x, y]: readonly [number, number]) => [x / SIZE[0], y / SIZE[1]];
  const made = await call(page, 'reshape', {
    photoId: null,
    ids: [art],
    flip: null,
    skew: null,
    corners: null,
    warp: null,
    plane: null,
    mockup: { at: at(ON.can), strength: 10 },
  });
  // All over the photo.
  const places = Array.from({ length: 400 }, (_, i): [number, number] => [
    ((i % 20) + 0.5) / 20,
    (Math.floor(i / 20) + 0.5) / 20,
  ]);
  const looks = async (file: Exported) =>
    (await decode(page, file, places)).pixels;
  const before = await looks(await exported(page, { photoId }));
  const print = before.filter((color) => near(color, [225, 0, 0], 12));
  expect(print.length).toBeGreaterThan(5);
  type Laid = { laid: object; id: string };
  const { laid } = (await photoOf(page, photoId, art)) as Laid;

  const project = await exported(page, { photoId, format: 'project' });
  const again = await pasteFile(page, {
    name: 'mug.toollyst',
    mimeType: '',
    buffer: project.bytes,
  });
  expect(again).not.toBe(photoId);
  expect(await looks(await exported(page, { photoId: again }))).toEqual(before);
  expect(((await photoOf(page, again, art)) as Laid).laid).toEqual(laid);
  // Still laid: it slides along the can.
  await call(page, 'reshape', {
    photoId: again,
    ids: [String(made.layerId)],
    flip: null,
    skew: null,
    corners: null,
    warp: null,
    plane: null,
    mockup: { u: 0.7 },
  });
  expect(await looks(await exported(page, { photoId: again }))).not.toEqual(
    before,
  );

  const psd = await exported(page, { photoId, format: 'psd' });
  const opened = await openImage(page, {
    name: 'mug.psd',
    mimeType: 'image/vnd.adobe.photoshop',
    buffer: psd.bytes,
  });
  const after = await looks(await exported(page, { photoId: opened }));
  const off = after.filter((color, i) => !near(color, before[i], 6));
  // An edge may be resampled a little otherwise.
  expect(off.length).toBeLessThan(4);
});
