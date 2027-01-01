import { expect, test } from '../../fixtures';
import {
  addLayer,
  box,
  call,
  colorsAt,
  exported,
  near,
  newCanvas,
  paste,
  photoOf,
  setValues,
  start,
  undo,
} from '../agent';

/*
 * Global swatches and named text styles as an agent uses them (swatches):
 * what follows one changes with it, what was set by hand since stays, and
 * the change is one undo. Checked on the finished picture.
 */

const BLANK = {
  photoId: null,
  id: null,
  name: null,
  swatch: null,
  style: null,
  to: null,
};

test('a global swatch recolors the layers that wear it, in one undo', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 200, '#ffffff');
  const left = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#000000',
    placement: box(0, 0, 0.5, 1),
  });
  const right = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#000000',
    placement: box(0.5, 0, 0.5, 1),
  });
  const made = await call(page, 'swatches', {
    ...BLANK,
    kind: 'swatch',
    action: 'set',
    name: 'Brand',
    swatch: { color: '#ff0000', global: true },
  });
  await call(page, 'swatches', {
    ...BLANK,
    kind: 'swatch',
    action: 'apply',
    id: made.id,
    to: { layers: [left.stepId, right.stepId] },
  });
  const points: [number, number][] = [
    [0.25, 0.5],
    [0.75, 0.5],
  ];
  const red = await colorsAt(page, points);
  expect(red.every((color) => near(color, [255, 0, 0]))).toBe(true);

  // The right one set by hand: it no longer follows.
  await setValues(page, right.stepId as string, { fill: '#00ff00' });
  await call(page, 'swatches', {
    ...BLANK,
    kind: 'swatch',
    action: 'set',
    id: made.id,
    swatch: { color: '#0000ff' },
  });
  const [blue, green] = await colorsAt(page, points);
  expect(near(blue, [0, 0, 255])).toBe(true);
  expect(near(green, [0, 255, 0])).toBe(true);

  await undo(page);
  const [back] = await colorsAt(page, points);
  expect(near(back, [255, 0, 0])).toBe(true);
});

test('a character style redefined restyles the letters that follow it', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 200, '#000000');
  const text = await addLayer(page, 'layer:text', {
    text: 'HHHH',
    color: '#ffffff',
    size: 30,
    position: 'center',
  });
  const style = await call(page, 'swatches', {
    ...BLANK,
    kind: 'character',
    action: 'set',
    name: 'Accent',
    style: { color: '#ff0000' },
  });
  await call(page, 'swatches', {
    ...BLANK,
    kind: 'character',
    action: 'apply',
    id: style.id,
    to: { stepId: text.stepId },
  });
  // Points over the middle, some on the letters.
  const grid: [number, number][] = [];
  for (let x = 0.1; x < 0.9; x += 0.02) {
    for (let y = 0.3; y < 0.7; y += 0.04) grid.push([x, y]);
  }
  const reds = await colorsAt(page, grid);
  await call(page, 'swatches', {
    ...BLANK,
    kind: 'character',
    action: 'set',
    id: style.id,
    style: { color: '#0000ff' },
  });
  const blues = await colorsAt(page, grid);
  const count = (colors: number[][], target: number[]) =>
    colors.filter((color) => near(color, target, 40)).length;
  expect(count(reds, [255, 0, 0])).toBeGreaterThan(5);
  expect(count(blues, [255, 0, 0])).toBe(0);
  // Each point as blue as it was red: the same letters. Not how many are
  // full, for the system draws a letter's edge a little by its color.
  for (const [i, [r, g, b]] of reds.entries()) {
    expect(near(blues[i], [b, g, r], 40), `${grid[i]}: ${blues[i]}`).toBe(true);
  }
  const photo = await call(page, 'get_photo', { photoId: null, detail: null });
  expect(
    (photo.library as { characterStyles: unknown }).characterStyles,
  ).toEqual([{ id: style.id, name: 'Accent', style: { color: '#0000ff' } }]);
});

test('swatches go out as an .ase file and come in from one, by the tool or pasted', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 100, 100, '#ffffff');
  for (const [name, color, global] of [
    ['Brand', '#e6001e', true],
    ['Paper', '#fafafa', false],
  ] as const) {
    await call(page, 'swatches', {
      ...BLANK,
      kind: 'swatch',
      action: 'set',
      name,
      swatch: { color, global },
    });
  }
  const file = await exported(page, { format: 'ase' });
  expect(file.name).toMatch(/\.ase$/);
  expect(file.bytes.subarray(0, 4).toString()).toBe('ASEF');

  type Swatch = { name: string; color: string; global: boolean };
  const swatchesOf = async () => {
    const { library } = (await photoOf(page)) as {
      library?: { swatches?: Swatch[] };
    };
    return library?.swatches?.map(({ name, color, global }) => [
      name,
      color,
      global,
    ]);
  };
  await newCanvas(page, 100, 100, '#ffffff');
  const made = await call(page, 'swatches', {
    ...BLANK,
    kind: 'swatch',
    action: 'set',
    swatch: { file: file.base64 },
  });
  expect(made.ids).toHaveLength(2);
  expect(await swatchesOf()).toEqual([
    ['Brand', '#e6001e', true],
    ['Paper', '#fafafa', false],
  ]);

  // Pasted (or dropped) on another photo, the file adds them too.
  await newCanvas(page, 100, 100, '#ffffff');
  await paste(page, [{ name: 'brand.ase', mimeType: '', buffer: file.bytes }]);
  await expect.poll(swatchesOf).toEqual([
    ['Brand', '#e6001e', true],
    ['Paper', '#fafafa', false],
  ]);
  // So does a web site's own style sheet, by the names it has for them.
  await paste(page, [
    {
      name: 'site.css',
      mimeType: 'text/css',
      buffer: Buffer.from(
        ':root { --sea: hsl(200 80% 40%); --again: #FAFAFA }',
      ),
    },
  ]);
  await expect.poll(swatchesOf).toEqual([
    ['Brand', '#e6001e', true],
    ['Paper', '#fafafa', false],
    ['sea', '#1481b8', false],
    ['again', '#fafafa', false],
  ]);
});

test('a harmony rule adds a color group, and its colors go on layers', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 200, '#ffffff');
  const shape = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#000000',
    placement: box(0, 0, 1, 1),
  });
  const made = (await call(page, 'swatches', {
    ...BLANK,
    kind: 'swatch',
    action: 'set',
    swatch: { color: '#ff0000', harmony: 'complementary' },
  })) as { ids: string[] };
  expect(made.ids).toHaveLength(5);
  const { library } = (await photoOf(page)) as {
    library: { swatches: { id: string; color: string; group?: string }[] };
  };
  expect(
    library.swatches.every(
      (swatch) => swatch.group === 'Complementary #ff0000',
    ),
  ).toBe(true);
  // Red's complement on the painter's wheel: green.
  const complement = library.swatches[3];
  await call(page, 'swatches', {
    ...BLANK,
    kind: 'swatch',
    action: 'apply',
    id: complement.id,
    to: { layers: [shape.stepId] },
  });
  const [color] = await colorsAt(page, [[0.5, 0.5]]);
  expect(color[1]).toBeGreaterThan(color[0] + 60);
  expect(color[1]).toBeGreaterThan(color[2] + 60);
});
