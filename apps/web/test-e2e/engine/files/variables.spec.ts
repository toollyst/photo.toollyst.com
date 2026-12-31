import { expect, test } from '../../fixtures';
import {
  addLayer,
  box,
  call,
  colorsAt,
  decode,
  exported,
  near,
  newCanvas,
  start,
  unzip,
} from '../agent';

/*
 * Photoshop's variables and data sets as an agent uses them (variables):
 * one design whose words, picture and a badge come from a sheet's rows,
 * applied one at a time and saved a file a row (Data Sets as Files)
 * without changing the photo.
 */

const NONE = {
  photoId: null,
  id: null,
  layer: null,
  kind: null,
  name: null,
  values: null,
  text: null,
  replace: null,
};

const RED = [255, 0, 0];
const BLUE = [0, 0, 255];
const GREEN = [0, 255, 0];
const WHITE = [255, 255, 255];

test('a design filled from a sheet, a file a row', async ({ page }) => {
  await start(page);
  const red = await newCanvas(page, 100, 100, '#ff0000');
  const blue = await newCanvas(page, 100, 100, '#0000ff');
  const design = await newCanvas(page, 200, 100, '#ffffff');
  // Named as the sheet names them.
  for (const [photoId, name] of [
    [red, 'red.jpg'],
    [blue, 'Blue'],
    [design, 'Card'],
  ]) {
    await call(page, 'rename_photo', { photoId, name });
  }
  const title = await addLayer(page, 'layer:text', { text: 'Hello' });
  const picture = await addLayer(page, 'layer:image', {
    photos: [blue],
    placement: box(0, 0, 0.5, 1),
  });
  const badge = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#00ff00',
    placement: box(0.75, 0, 0.25, 1),
  });
  for (const [layer, kind, name] of [
    [title.stepId, 'text', 'title'],
    [picture.stepId, 'picture', 'photo'],
    [badge.layerId, 'visibility', 'badge'],
  ]) {
    await call(page, 'variables', {
      ...NONE,
      action: 'define',
      layer,
      kind,
      name,
    });
  }
  const sheet = await call(page, 'variables', {
    ...NONE,
    action: 'import',
    text: 'title\tphoto\tbadge\nSpring\tred\tfalse\nAutumn\tBlue\ttrue',
  });
  expect(sheet).toMatchObject({ sets: 2, unknown: [] });

  const points: [number, number][] = [
    [0.25, 0.9],
    [0.9, 0.5],
  ];
  const applied = await call(page, 'variables', {
    ...NONE,
    action: 'apply',
    id: 'Data Set 1',
  });
  expect(applied.missing).toEqual([]);
  const [left, right] = await colorsAt(page, points);
  expect(near(left, RED)).toBe(true);
  expect(near(right, WHITE)).toBe(true);
  const photo = await call(page, 'get_photo', {
    photoId: design,
    detail: title.stepId,
  });
  expect(JSON.stringify(photo)).toContain('Spring');

  // A file a set, the photo as it was.
  const zip = await exported(page, { format: 'sets' });
  expect(zip.mimeType).toBe('application/zip');
  const files = unzip(zip.bytes);
  expect(files.map((file) => file.name)).toEqual([
    'Card-01-Data Set 1.png',
    'Card-02-Data Set 2.png',
  ]);
  const [spring, autumn] = await Promise.all(
    files.map((file) =>
      decode(
        page,
        { base64: file.bytes.toString('base64'), mimeType: 'image/png' },
        points,
      ),
    ),
  );
  expect(near(spring.pixels[0], RED)).toBe(true);
  expect(near(spring.pixels[1], WHITE)).toBe(true);
  expect(near(autumn.pixels[0], BLUE)).toBe(true);
  expect(near(autumn.pixels[1], GREEN)).toBe(true);
  const [still] = await colorsAt(page, points);
  expect(near(still, RED)).toBe(true);
});
