import type { Page } from '@playwright/test';

import {
  bringCutoutModel,
  callTool,
  expect,
  photo,
  stubCutoutModel,
  test,
} from '../fixtures';
import {
  addLayer,
  call,
  colorsAt,
  decode,
  exported,
  newCanvas,
  openImage,
  photoOf,
  refused,
  setValues,
  start,
} from './agent';

/*
 * A layer that couldn't be drawn is never missing from a file in silence
 * (E-12): every way of making one says which layer isn't in it and why,
 * and pixels that would lose the layer for good aren't made. The layer
 * that fails here is a pattern fill with no picture.
 */

/** The left and right of a picture. */
const EDGES: [number, number][] = [
  [0.1, 0.5],
  [0.9, 0.5],
];

const WHY = 'This pattern has no picture.';
const SAID = `“Pattern fill” couldn’t be drawn and isn’t in it: ${WHY}`;

/** A canvas with a red box, and a pattern that can't be drawn over it. */
async function design(page: Page, name = 'Card') {
  const photoId = await newCanvas(page, 200, 100, '#ffffff', name);
  const box = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff0000',
    placement: { x: 0, y: 0, width: 0.5, height: 1, rotation: 0 },
  });
  const bad = await addLayer(page, 'layer:pattern', { pattern: 'image' });
  return { photoId, box, bad };
}

/** What a tool says of the file it hands back. */
async function saidOf(page: Page, name: string, args: Record<string, unknown>) {
  const result = await callTool(page, name, args, 'auto');
  if (result.isError) throw new Error(`${name} failed: ${result.text}`);
  return result.text;
}

test('every format Export saves says what isn’t in it; a project keeps the layer', async ({
  page,
}) => {
  await start(page);
  const { photoId } = await design(page);
  for (const format of [
    null,
    'svg',
    'pdf',
    'pdfx',
    'pdfx1a',
    'cmyk',
    'psd',
  ] as const) {
    const text = await saidOf(page, 'export', {
      photoId,
      saveFor: 'original',
      format,
    });
    expect(text, String(format)).toContain(SAID);
  }
  // The image made again, smaller or deeper, too.
  for (const [saveFor, bits] of [
    ['small', null],
    ['original', 16],
  ] as const) {
    const text = await saidOf(page, 'export', {
      photoId,
      saveFor,
      format: null,
      ...(bits ? { bits } : {}),
    });
    expect(text, `${saveFor} ${bits}`).toContain(SAID);
  }
  const project = await saidOf(page, 'export', {
    photoId,
    saveFor: 'original',
    format: 'project',
  });
  expect(project).not.toContain('couldn’t be drawn');
});

test('layer comps and slices, drawn apart, say it of what they draw', async ({
  page,
}) => {
  await start(page);
  const { photoId, bad } = await design(page);
  const comp = { photoId, id: null, comment: null, uses: null };
  await call(page, 'comps', { ...comp, action: 'save', name: 'With it' });
  // Hidden in the photo as it is now, on in the comp.
  await call(page, 'set_hidden', { photoId, id: bad.stepId, hidden: true });
  await call(page, 'slices', {
    photoId,
    action: 'add',
    id: null,
    name: 'Left',
    box: { x: 0, y: 0, width: 0.5, height: 1 },
    of: null,
    alone: null,
    ids: null,
    scales: null,
  });
  const ask = { photoId, saveFor: 'original' };
  expect(await saidOf(page, 'export', { ...ask, format: null })).not.toContain(
    'couldn’t be drawn',
  );
  expect(await saidOf(page, 'export', { ...ask, format: 'comps' })).toContain(
    SAID,
  );
  expect(
    await saidOf(page, 'export', { ...ask, format: 'slices' }),
  ).not.toContain('couldn’t be drawn');
  await call(page, 'set_hidden', { photoId, id: bad.stepId, hidden: false });
  expect(await saidOf(page, 'export', { ...ask, format: 'slices' })).toContain(
    SAID,
  );
});

test('several photos: an export, a print, a book, a slideshow and a gallery name the photo', async ({
  page,
}) => {
  await start(page);
  const { photoId } = await design(page, 'Card');
  const plain = await newCanvas(page, 200, 100, '#0000ff', 'Plain');
  const photoIds = [plain, photoId];
  const named = `“Pattern fill” of Card.png couldn’t be drawn and isn’t in it: ${WHY}`;
  const common = { photoIds, settings: null, save: null };
  for (const [name, args] of [
    ['export_photos', { ...common, preset: null }],
    // Small pages: what they say is looked at, not how they print.
    ['print_photos', { ...common, template: null, settings: { ppi: 50 } }],
    ['book_photos', { ...common, settings: { ppi: 50 } }],
    [
      'slideshow_photos',
      {
        ...common,
        template: null,
        settings: { format: 'pdf' },
        music: null,
      },
    ],
    ['web_gallery', common],
  ] as const) {
    expect(await saidOf(page, name, args), name).toContain(named);
  }
});

test('a photo shown on another: the other’s file says whose layer is missing', async ({
  page,
}) => {
  await start(page);
  const { photoId: card } = await design(page, 'Card');
  const poster = await newCanvas(page, 200, 100, '#ffffff', 'Poster');
  await addLayer(page, 'layer:image', { photos: [card] }, null, poster);
  const args = { photoId: poster, saveFor: 'original', format: null };
  expect(await saidOf(page, 'export', args)).toContain(WHY);
  // And an agent that only looks is told too.
  const look = await callTool(
    page,
    'render_photo',
    { photoId: card, longestSide: 200, region: null, proof: null },
    'ask',
  );
  expect(look.text).toContain(SAID);
});

test('merging, rasterizing or stamping a layer that can’t be drawn changes nothing', async ({
  page,
}) => {
  await start(page);
  const { photoId, box, bad } = await design(page);
  const before = await photoOf(page, photoId, 'layers');
  for (const [action, id, others] of [
    ['merge', bad.stepId, [box.stepId]],
    ['rasterize', bad.stepId, null],
    ['stamp', bad.stepId, null],
  ] as const) {
    const words = await refused(page, 'layer', {
      photoId,
      id,
      action,
      with: others,
      name: null,
    });
    expect(words, action).toContain('the pixels would be without it');
    expect(words, action).toContain(WHY);
  }
  expect((await photoOf(page, photoId, 'layers')).layers).toEqual(
    before.layers,
  );
  // Without it, the rest merges as before.
  const other = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#0000ff',
    placement: { x: 0.5, y: 0, width: 0.5, height: 1, rotation: 0 },
  });
  await call(page, 'layer', {
    photoId,
    id: other.stepId,
    action: 'merge',
    with: [box.stepId],
    name: null,
  });
  const [left, right] = await colorsAt(page, [
    [0.25, 0.5],
    [0.75, 0.5],
  ]);
  expect(left).toEqual([255, 0, 0]);
  expect(right).toEqual([0, 0, 255]);
});

test('several on one layer, and in a layer in it: each is said, and none is merged away', async ({
  page,
}) => {
  await stubCutoutModel(page, { fail: true });
  await start(page);
  const photoId = await newCanvas(page, 200, 100, '#ffffff', 'Card');
  const half = (x: number, fill: string) => ({
    shape: 'rect',
    fill,
    placement: { x, y: 0, width: 0.5, height: 1, rotation: 0 },
  });
  const red = await addLayer(page, 'layer:shape', half(0, '#ff0000'));
  const outer = red.layerId as string;
  const pattern = () =>
    addLayer(page, 'layer:pattern', { pattern: 'image' }, outer);
  const first = await pattern();
  const second = await pattern();
  const cutout = await addLayer(page, 'layer:cutout', null, outer);
  const inner = (await addLayer(page, 'layer:board', null, outer))
    .layerId as string;
  const deep = await addLayer(
    page,
    'layer:pattern',
    { pattern: 'image' },
    inner,
  );
  const green = await addLayer(
    page,
    'layer:shape',
    half(0.5, '#00ff00'),
    outer,
  );
  const names = { photoId, action: 'rename', with: null };
  await call(page, 'layer', { ...names, id: outer, name: 'Outer' });
  await call(page, 'layer', { ...names, id: inner, name: 'Inner' });

  // Each by its own id, with its own reason; the ones drawn are not named.
  const NO_MODEL =
    'Couldn’t load the background remover. Check your connection and try again.';
  await expect
    .poll(async () => (await photoOf(page, photoId)).failed)
    .toEqual([
      { stepId: first.stepId, error: WHY },
      { stepId: second.stepId, error: WHY },
      { stepId: cutout.stepId, error: NO_MODEL },
      { stepId: deep.stepId, error: WHY },
    ]);
  // The file's words: a layer's reason once, a layer in it by its own name.
  const text = await saidOf(page, 'export', {
    photoId,
    saveFor: 'original',
    format: null,
  });
  for (const said of [
    `“Outer” couldn’t be drawn and isn’t in it: ${WHY}`,
    `“Outer” couldn’t be drawn and isn’t in it: ${NO_MODEL}`,
    `“Inner” couldn’t be drawn and isn’t in it: ${WHY}`,
  ]) {
    expect(text).toContain(said);
  }

  // None of them goes into another's pixels, whichever it is.
  const before = await photoOf(page, photoId, 'layers');
  for (const [action, id, others] of [
    ['merge', green.stepId, [first.stepId]],
    ['merge', green.stepId, [second.stepId]],
    ['rasterize', inner, null],
    ['rasterize', outer, null],
  ] as const) {
    const words = await refused(page, 'layer', {
      photoId,
      id,
      action,
      with: others,
      name: null,
    });
    expect(words, `${action} ${id}`).toContain('the pixels would be without');
  }
  expect((await photoOf(page, photoId, 'layers')).layers).toEqual(
    before.layers,
  );

  // One set right is no longer named, though a later step was drawn last.
  await setValues(page, first.stepId as string, { pattern: 'stripes' });
  await expect
    .poll(async () =>
      ((await photoOf(page, photoId)).failed as { stepId: string }[]).map(
        (each) => each.stepId,
      ),
    )
    .toEqual([second.stepId, cutout.stepId, deep.stepId]);
});

test('what an agent proposed is baked by the same rule, as the draft has it', async ({
  page,
}) => {
  await start(page);
  const photoId = await newCanvas(page, 200, 100, '#ffffff', 'Card');
  const draft = (name: string, args: Record<string, unknown>) =>
    call(page, name, { photoId, ...args }, 'propose');
  const layer = (toolId: string, values: Record<string, unknown>) =>
    draft('add_layer', { toolId, values, layerId: null });
  const box = await layer('layer:shape', { shape: 'rect', fill: '#ff0000' });
  const bad = await layer('layer:pattern', { pattern: 'image' });
  const bake = { photoId, name: null };
  for (const args of [
    { action: 'merge', id: bad.stepId, with: [box.stepId] },
    { action: 'rasterize', id: bad.stepId, with: null },
    { action: 'stamp', id: bad.stepId, with: null },
  ]) {
    const words = await refused(page, 'layer', { ...bake, ...args }, 'propose');
    expect(words, args.action).toContain('the pixels would be without it');
    expect(words, args.action).toContain(WHY);
  }
  // Set right in the draft, it merges.
  await draft('set_values', {
    stepId: bad.stepId,
    values: { pattern: 'stripes' },
    props: null,
  });
  const merge = { ...bake, action: 'merge', id: bad.stepId };
  await call(page, 'layer', { ...merge, with: [box.stepId] }, 'propose');
});

test('a layer that fails in the photo and is set right in the draft bakes there', async ({
  page,
}) => {
  await start(page);
  const { photoId, bad } = await design(page);
  const set = { photoId, stepId: bad.stepId, props: null };
  await call(
    page,
    'set_values',
    { ...set, values: { pattern: 'stripes' } },
    'propose',
  );
  const bake = { photoId, id: bad.stepId, name: null, with: null };
  await call(page, 'layer', { ...bake, action: 'rasterize' }, 'propose');
});

test('a layer hidden and not drawn isn’t rasterized away', async ({ page }) => {
  await start(page);
  const { photoId, bad } = await design(page);
  await call(page, 'set_hidden', { photoId, id: bad.stepId, hidden: true });
  const bake = { photoId, id: bad.stepId, name: null, with: null };
  expect(
    await refused(page, 'layer', { ...bake, action: 'rasterize' }),
  ).toContain(WHY);
});

test('a copy of a selection minds the layer copied, not one that isn’t in it', async ({
  page,
}) => {
  await start(page);
  const { photoId, box, bad } = await design(page);
  await call(page, 'select_area', {
    photoId,
    kind: 'rect',
    how: 'replace',
    xy: [0, 0, 0.5, 1],
    tolerance: null,
    contiguous: null,
    layerId: null,
    range: null,
    colors: null,
    strokes: null,
    channel: null,
    mask: null,
    people: null,
  });
  const copy = {
    photoId,
    action: 'copy',
    ids: [box.stepId],
    amount: null,
    color: null,
    refine: null,
  };
  await call(page, 'selection', copy);
  expect(
    await refused(page, 'selection', { ...copy, ids: [bad.stepId] }),
  ).toContain(WHY);
});

test('a photo with a layer missing, shown on another, isn’t made pixels there', async ({
  page,
}) => {
  await start(page);
  const { photoId: card } = await design(page, 'Card');
  const poster = await newCanvas(page, 200, 100, '#ffffff', 'Poster');
  const values = { photos: [card] };
  const shown = await addLayer(page, 'layer:image', values, null, poster);
  const bake = { photoId: poster, name: null, with: null };
  const named = '“Pattern fill” of Card.png couldn’t be drawn';
  for (const action of ['rasterize', 'stamp']) {
    const words = await refused(page, 'layer', {
      ...bake,
      id: shown.stepId,
      action,
    });
    expect(words, action).toContain(named);
    expect(words, action).toContain(WHY);
  }
  // The same when it is only proposed.
  const other = await newCanvas(page, 200, 100, '#ffffff', 'Other');
  const drafted = await call(
    page,
    'add_layer',
    { photoId: other, toolId: 'layer:image', values, layerId: null },
    'propose',
  );
  const words = await refused(
    page,
    'layer',
    { ...bake, photoId: other, id: drafted.stepId, action: 'rasterize' },
    'propose',
  );
  expect(words).toContain(named);
  // The other layers of the poster still bake.
  const box = await addLayer(
    page,
    'layer:shape',
    { shape: 'rect', fill: '#00ff00' },
    null,
    poster,
  );
  await call(page, 'layer', { ...bake, id: box.stepId, action: 'rasterize' });
});

test('a watermark or a backdrop that is a photo with a layer missing is said', async ({
  page,
}) => {
  await start(page);
  const { photoId: card } = await design(page, 'Card');
  const plain = await newCanvas(page, 200, 100, '#0000ff', 'Plain');
  const other = await newCanvas(page, 200, 100, '#00ff00', 'Other');
  const named = `“Pattern fill” of Card.png couldn’t be drawn and isn’t in it: ${WHY}`;
  const mark = {
    text: null,
    picture: card,
    color: null,
    opacity: null,
    size: null,
    anchor: null,
    inset: null,
  };
  const marked = { photoIds: [plain, other], preset: null };
  const settings = { watermark: mark };
  const made = await callTool(
    page,
    'export_photos',
    { ...marked, settings, save: true },
    'auto',
  );
  expect(made.isError, made.text).toBeFalsy();
  const { files } = JSON.parse(made.text) as { files: { note?: string }[] };
  expect(files.map((file) => file.note)).toEqual([named, named]);
  // The person hears it once, however many files it is on.
  await expect(page.getByText(named, { exact: true })).toBeVisible();

  const backdrop = { photo: card, opacity: 50 };
  const common = { photoIds: [plain], save: null };
  expect(
    await saidOf(page, 'book_photos', {
      ...common,
      settings: { backdrop, ppi: 50 },
    }),
  ).toContain(named);
  expect(
    await saidOf(page, 'slideshow_photos', {
      ...common,
      template: null,
      settings: { backdrop, format: 'pdf' },
      music: null,
    }),
  ).toContain(named);

  // Kept with a preset, the logo would be without it for good.
  const preset = { action: 'save', name: 'Signed', from: null, settings };
  const words = await refused(page, 'export_presets', preset);
  expect(words).toContain('Couldn’t save the preset: “Pattern fill” of Card');
});

test('several photos: one that saves its own files is named too', async ({
  page,
}) => {
  await start(page);
  const plain = await newCanvas(page, 200, 100, '#0000ff', 'Plain');
  const { photoId: boards } = await design(page, 'Boards');
  await call(page, 'artboards', {
    photoId: boards,
    action: 'add',
    which: null,
    name: null,
    rect: null,
    gap: null,
    art: null,
  });
  const named = `“Pattern fill” of Boards.png couldn’t be drawn and isn’t in it: ${WHY}`;
  const args = { preset: null, settings: null };
  const text = await saidOf(page, 'export_photos', {
    ...args,
    photoIds: [plain, boards],
    save: true,
  });
  expect(text).toContain(named);
  await expect(page.getByText(named, { exact: true })).toBeVisible();
  // On its own, there is no other to tell it from.
  expect(
    await saidOf(page, 'export_photos', {
      ...args,
      photoIds: [boards],
      save: null,
    }),
  ).toContain(SAID);
});

test('a layer that waited on the network is drawn once it is back', async ({
  page,
}) => {
  await stubCutoutModel(page, { fail: true });
  await start(page);
  const photoId = await openImage(page, photo('product.png', 320, 200));
  await addLayer(page, 'layer:cutout');
  const before = await decode(page, await exported(page), EDGES);
  expect(before.pixels.map((pixel) => pixel[3])).toEqual([255, 255]);
  expect((await photoOf(page, photoId)).failed).toHaveLength(1);
  // The model can be had again.
  await bringCutoutModel(page);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect
    .poll(async () => (await photoOf(page, photoId)).failed)
    .toBeUndefined();
  // The model keeps the left: the right is cut away, as it wasn't before.
  const [kept, cut] = (await decode(page, await exported(page), EDGES)).pixels;
  expect([kept[3], cut[3]]).toEqual([255, 0]);
});

test('a hidden layer a PSD carries, a frame that shows one, and a clip by one: each is said', async ({
  page,
}) => {
  await start(page);
  const { photoId, box, bad } = await design(page);
  const file = { photoId, saveFor: 'original' };
  await call(page, 'set_hidden', { photoId, id: bad.layerId, hidden: true });
  // The picture is whole without it; a PSD carries it hidden, and empty.
  expect(await saidOf(page, 'export', { ...file, format: null })).not.toContain(
    'couldn’t be drawn',
  );
  expect(await saidOf(page, 'export', { ...file, format: 'psd' })).toContain(
    SAID,
  );
  // Clipped by it: the box is on, and drawn without its clip.
  await call(page, 'clip', {
    photoId,
    ids: [box.layerId],
    by: bad.layerId,
    hide: true,
  });
  expect(await saidOf(page, 'export', { ...file, format: null })).toContain(
    WHY,
  );
  expect((await photoOf(page, photoId)).failed).toMatchObject([{ error: WHY }]);
  await call(page, 'undo', { photoId, redo: false });
  // A frame that shows it, the other as the picture is.
  const frame = {
    photoId,
    index: null,
    to: null,
    count: null,
    frame: null,
    settings: null,
    perspective: null,
  };
  await call(page, 'animation', {
    ...frame,
    action: 'add',
    frame: { delay: 100, changes: null, clear: null },
  });
  await call(page, 'animation', {
    ...frame,
    action: 'set',
    index: 1,
    frame: {
      delay: null,
      changes: [
        { id: bad.layerId, hidden: false, dx: null, dy: null, opacity: null },
      ],
      clear: null,
    },
  });
  expect(await saidOf(page, 'export', { ...file, format: 'gif' })).toContain(
    SAID,
  );
});
