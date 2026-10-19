import { initializeCanvas, readPsd } from 'ag-psd';

import { expect, stubAgPsd, test } from '../fixtures';
import {
  addLayer,
  box,
  call,
  colorsAt,
  exported,
  near,
  newCanvas,
  openImage,
  photoOf,
  setValues,
  start,
} from './agent';

/*
 * Layers in layers, as Photoshop's groups in groups: a layer inside a
 * layer draws onto it with its own opacity, and the outer one onto the
 * picture with its own; a hidden outer layer hides what is in it; a
 * Photoshop file keeps the nesting both ways.
 */

// Node has no canvas: ag-psd reads pixels into plain image data.
initializeCanvas(
  () => {
    throw new Error('No canvas here');
  },
  (width, height) =>
    ({
      width,
      height,
      data: new Uint8ClampedArray(width * height * 4),
    }) as ImageData,
);

/**
 * A white canvas with a black square over all of it on layer "Inner",
 * inside layer "Outer". Their ids and the square's.
 */
async function nested(page: Parameters<typeof start>[0]) {
  await newCanvas(page, 100, 100, '#ffffff');
  const square = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#000000',
    placement: box(0, 0, 1, 1),
  });
  const outer = square.layerId as string;
  // An empty layer in Outer, and the square moved onto it.
  const inner = (await addLayer(page, 'layer:board', null, outer))
    .layerId as string;
  await call(page, 'move_into_layer', {
    photoId: null,
    id: square.stepId,
    layerId: inner,
  });
  await call(page, 'layer', {
    photoId: null,
    id: inner,
    action: 'rename',
    name: 'Inner',
    with: null,
  });
  return { outer, inner, square: square.stepId as string };
}

test('a layer at 50 % in a layer at 50 % covers a quarter', async ({
  page,
}) => {
  await start(page);
  const { outer, inner } = await nested(page);
  const read = await photoOf(page);
  // Inner is read inside Outer.
  const [layer] = read.layers as { groupId: string; contains: unknown[] }[];
  expect(layer.groupId).toBe(outer);
  expect(JSON.stringify(layer.contains)).toContain(inner);
  expect((await colorsAt(page, [[0.5, 0.5]]))[0]).toEqual([0, 0, 0]);
  await setValues(page, outer, { opacity: 50 });
  await setValues(page, inner, { opacity: 50 });
  // A quarter black over white.
  const [middle] = await colorsAt(page, [[0.5, 0.5]]);
  expect(near(middle, [191, 191, 191])).toBe(true);
});

test('a hidden layer hides the layers in it', async ({ page }) => {
  await start(page);
  const { outer } = await nested(page);
  await call(page, 'set_hidden', { photoId: null, id: outer, hidden: true });
  expect((await colorsAt(page, [[0.5, 0.5]]))[0]).toEqual([255, 255, 255]);
  await call(page, 'set_hidden', { photoId: null, id: outer, hidden: false });
  expect((await colorsAt(page, [[0.5, 0.5]]))[0]).toEqual([0, 0, 0]);
});

test('ungrouping the inner layer puts its things on the outer one', async ({
  page,
}) => {
  await start(page);
  const { outer, inner, square } = await nested(page);
  await setValues(page, inner, { opacity: 50 });
  await call(page, 'layer', {
    photoId: null,
    id: inner,
    action: 'ungroup',
    name: null,
    with: null,
  });
  const read = JSON.stringify(await photoOf(page));
  expect(read).not.toContain(inner);
  expect(read).toContain(square);
  // Its 50 % went with it.
  expect((await colorsAt(page, [[0.5, 0.5]]))[0]).toEqual([0, 0, 0]);
  expect(read).toContain(outer);
});

test('a Photoshop file keeps layers in layers, out and back in', async ({
  page,
}) => {
  await stubAgPsd(page);
  await start(page);
  const { outer, inner, square } = await nested(page);
  // A third layer, in Inner, holding the square.
  const core = (await addLayer(page, 'layer:board', null, inner))
    .layerId as string;
  await call(page, 'move_into_layer', {
    photoId: null,
    id: square,
    layerId: core,
  });
  await setValues(page, outer, { opacity: 50 });
  await setValues(page, inner, { opacity: 50 });
  const file = await exported(page, { format: 'psd' });
  const psd = readPsd(file.bytes, {
    useImageData: true,
    skipThumbnail: true,
  });
  const [background, group] = psd.children ?? [];
  expect(background.name).toBe('Background');
  // Outer is a group of the file holding Inner, a group holding the
  // square's layer; Outer and Inner each at 50 %.
  expect(group.opacity).toBeCloseTo(0.5, 2);
  expect(group.children).toHaveLength(1);
  const [innerGroup] = group.children ?? [];
  expect(innerGroup.name).toBe('Inner');
  expect(innerGroup.opacity).toBeCloseTo(0.5, 2);
  expect(innerGroup.children).toHaveLength(1);
  expect(innerGroup.children?.[0].imageData).toBeDefined();

  await openImage(page, {
    name: 'nested.psd',
    mimeType: 'image/vnd.adobe.photoshop',
    buffer: file.bytes,
  });
  const read = await photoOf(page);
  const layers = read.layers as {
    name?: string;
    contains?: { kind?: string; name?: string }[];
  }[];
  // Back in as Background, then Outer with Inner a layer in it.
  const opened = layers.find((each) =>
    each.contains?.some(
      (inside) => inside.kind === 'layer' && inside.name === 'Inner',
    ),
  );
  expect(opened).toBeDefined();
  const [middle] = await colorsAt(page, [[0.5, 0.5]]);
  expect(near(middle, [191, 191, 191])).toBe(true);
});
