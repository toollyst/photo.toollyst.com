import { expect, jpegWithExif, photo, test } from '../../fixtures';
import {
  addLayer,
  call,
  colorsAt,
  exported,
  newCanvas,
  openImage,
  photoOf,
  photos,
  refused,
  start,
  textOf,
  undo,
} from '../agent';

/*
 * Lightroom's library, as an agent drives it: stars, flags, labels,
 * keywords and text on photos open or kept, what a file says about itself,
 * finding works by them, collections, snapshots, virtual copies and syncing
 * chosen settings (into works that aren't open too). Works are written a moment after a change, so what
 * Recent lists is waited for.
 */

const NONE = {
  rating: null,
  flag: null,
  label: null,
  keywords: null,
  addKeywords: null,
  removeKeywords: null,
  title: null,
  caption: null,
  creator: null,
  copyright: null,
};

type Listed = { works: { workId: string; rating?: number }[] };

/** The works list_recent finds with a filter (or in a collection). */
const found = async (
  page: Parameters<typeof call>[0],
  filter: Record<string, unknown> | null,
  collection: string | null = null,
) =>
  (
    (await call(
      page,
      'list_recent',
      { name: null, limit: null, filter, collection },
      'ask',
    )) as unknown as Listed
  ).works.map((work) => work.workId);

test('a photo’s file says its camera and date; what is said about it is kept with its work', async ({
  page,
}) => {
  await start(page);
  const trip = await openImage(page, await jpegWithExif(page));
  const plain = await openImage(page, photo('plain.png'));
  const read = await call(page, 'get_metadata', { ids: [trip] }, 'ask');
  expect(read.photos).toEqual([
    expect.objectContaining({
      id: trip,
      file: expect.objectContaining({
        camera: 'Google Pixel Test',
        taken: '2026-09-29T18:35:12',
      }),
    }),
  ]);

  const said = await call(page, 'set_metadata', {
    ...NONE,
    ids: [trip, plain],
    rating: 4,
    label: 'green',
    addKeywords: ['trip'],
  });
  expect(said.changed).toEqual([trip, plain]);
  await call(page, 'set_metadata', {
    ...NONE,
    ids: [trip],
    rating: 5,
    flag: 'pick',
    title: 'Evening walk',
  });
  // Not an edit: nothing to undo.
  expect((await undo(page, trip)).changed).toBe(false);
  const now = await call(page, 'get_metadata', { ids: [trip, plain] }, 'ask');
  expect(now.photos).toEqual([
    expect.objectContaining({
      rating: 5,
      flag: 'pick',
      label: 'green',
      keywords: ['trip'],
      title: 'Evening walk',
    }),
    expect.objectContaining({ rating: 4, label: 'green' }),
  ]);
});

test('finds works by stars, flag, keywords, camera and day taken', async ({
  page,
}) => {
  await start(page);
  const trip = await openImage(page, await jpegWithExif(page));
  const plain = await openImage(page, photo('plain.png'));
  await addLayer(page, 'layer:grain', null, null, trip);
  await call(page, 'set_metadata', {
    ...NONE,
    ids: [trip],
    rating: 5,
    flag: 'pick',
    keywords: ['trip', 'evening'],
  });
  await call(page, 'set_metadata', {
    ...NONE,
    ids: [plain],
    flag: 'reject',
  });
  await expect.poll(() => found(page, { minRating: 5 })).toEqual([trip]);
  expect(await found(page, { flags: ['reject'] })).toEqual([plain]);
  expect(await found(page, { keywords: ['EVENING'] })).toEqual([trip]);
  expect(await found(page, { camera: 'pixel' })).toEqual([trip]);
  expect(
    await found(page, { takenFrom: '2026-09-29', takenTo: '2026-09-29' }),
  ).toEqual([trip]);
  expect(await found(page, { edited: false })).toEqual([plain]);
});

test('Edit Capture Time sets, shifts and reverts when photos were taken', async ({
  page,
}) => {
  await start(page);
  const trip = await openImage(page, await jpegWithExif(page));
  const plain = await openImage(page, photo('plain.png'));
  // The first photo set to a time; one with no time takes it as it is.
  const set = await call(page, 'set_metadata', {
    ...NONE,
    ids: [trip, plain],
    taken: '2026-09-30T09:00:00',
  });
  expect(set.taken).toEqual({
    [trip]: '2026-09-30T09:00:00',
    [plain]: '2026-09-30T09:00:00',
  });
  // A camera an hour ahead: every time moved back.
  const shifted = await call(page, 'set_metadata', {
    ...NONE,
    ids: [trip],
    taken: { shiftMinutes: -60 },
  });
  expect(shifted.taken).toEqual({ [trip]: '2026-09-30T08:00:00' });
  const day = { takenFrom: '2026-09-30', takenTo: '2026-09-30' };
  await expect
    .poll(async () => (await found(page, day)).sort())
    .toEqual([trip, plain].sort());

  // Back to what its file says.
  await call(page, 'set_metadata', { ...NONE, ids: [trip], taken: 'revert' });
  await expect
    .poll(() => found(page, { takenFrom: '2026-09-29', takenTo: '2026-09-29' }))
    .toEqual([trip]);
});

test('collections by hand and smart', async ({ page }) => {
  await start(page);
  const a = await openImage(page, photo('a.png'));
  const b = await openImage(page, photo('b.png'));
  await call(page, 'set_metadata', { ...NONE, ids: [b], rating: 3 });
  const made = await call(page, 'collection', {
    action: 'create',
    collectionId: null,
    name: 'Portfolio',
    workIds: [a],
    filter: null,
  });
  const smart = await call(page, 'collection', {
    action: 'create',
    collectionId: null,
    name: 'Three stars and up',
    workIds: null,
    filter: { minRating: 3 },
  });
  await expect
    .poll(() => found(page, null, String(smart.collectionId)))
    .toEqual([b]);
  expect(await found(page, null, String(made.collectionId))).toEqual([a]);
  const listed = await call(page, 'list_collections', {}, 'ask');
  expect(
    (listed.collections as { name: string }[]).map((each) => each.name),
  ).toEqual(['Portfolio', 'Three stars and up']);
});

test('a snapshot to go back to, as one undo, kept when the work opens again', async ({
  page,
}) => {
  await start(page);
  const id = await openImage(page, photo('beach.png'));
  await addLayer(page, 'layer:adjust', { exposure: 30 });
  const taken = await call(page, 'snapshots', {
    photoId: id,
    action: 'take',
    snapshotId: null,
    name: 'Bright',
  });
  await addLayer(page, 'layer:grain');
  expect(textOf(await photoOf(page, id))).toContain('layer:grain');
  const back = await call(page, 'snapshots', {
    photoId: id,
    action: 'restore',
    snapshotId: taken.snapshotId,
    name: null,
  });
  expect(back.did).toBe('Go back to Bright');
  expect(textOf(await photoOf(page, id))).not.toContain('layer:grain');
  await undo(page, id);
  expect(textOf(await photoOf(page, id))).toContain('layer:grain');

  await call(page, 'set_metadata', { ...NONE, ids: [id], rating: 2 });
  // Its work keeps both: closed and opened again, they are there.
  await expect.poll(() => found(page, { minRating: 2 })).toEqual([id]);
  await call(page, 'close_photo', { photoId: id });
  // The device kept only the settings: the person picks the photo again.
  await call(page, 'open_recent', { workId: id }, 'propose');
  const ask = page.getByRole('dialog', { name: 'Pick the photo again' });
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    ask.getByRole('button', { name: 'Pick the photo' }).click(),
  ]);
  await chooser.setFiles([photo('beach.png')]);
  await expect(ask).toBeHidden();
  // The question goes as the file is picked; the photo opens once it is read.
  await expect
    .poll(async () => (await photos(page)).map((each) => each.photoId))
    .toEqual([id]);
  const again = await call(page, 'snapshots', {
    photoId: id,
    action: 'list',
    snapshotId: null,
    name: null,
  });
  expect(again.snapshots).toEqual([
    expect.objectContaining({ name: 'Bright', layers: 1 }),
  ]);
  const read = await call(page, 'get_metadata', { ids: [id] }, 'ask');
  expect(read.photos).toEqual([expect.objectContaining({ rating: 2 })]);
});

test('the History Brush paints back a snapshot, or the photo as opened, only where it goes', async ({
  page,
}) => {
  await start(page);
  const id = await newCanvas(page, 200, 100);
  const white = await call(page, 'snapshots', {
    photoId: id,
    action: 'take',
    snapshotId: null,
    name: 'White',
  });
  await addLayer(page, 'layer:fill', { color: '#ff0000' });
  const across = { points: [0, 0.5, 1, 0.5], size: 20, soft: 0 };
  await call(page, 'snapshots', {
    photoId: id,
    action: 'paint',
    snapshotId: white.snapshotId,
    name: null,
    strokes: [across],
  });
  // White along the stroke, red where it did not go.
  expect(
    await colorsAt(page, [
      [0.5, 0.5],
      [0.5, 0.1],
    ]),
  ).toEqual([
    [255, 255, 255],
    [255, 0, 0],
  ]);
  // As opened, down the left: white there too, one undo for each.
  await call(page, 'snapshots', {
    photoId: id,
    action: 'paint',
    snapshotId: null,
    name: null,
    strokes: [{ points: [0.1, 0, 0.1, 1], size: 20, soft: 0 }],
  });
  expect(await colorsAt(page, [[0.1, 0.1]])).toEqual([[255, 255, 255]]);
  await undo(page, id);
  expect(await colorsAt(page, [[0.1, 0.1]])).toEqual([[255, 0, 0]]);
});

test('what is said about a closed work changes in Recent', async ({ page }) => {
  await start(page);
  const id = await openImage(page, photo('closed.png'));
  await addLayer(page, 'layer:grain');
  await expect.poll(() => found(page, null)).toEqual([id]);
  await call(page, 'close_photo', { photoId: id });
  await call(page, 'set_metadata', {
    ...NONE,
    ids: [id],
    label: 'purple',
    addKeywords: ['later'],
  });
  await expect
    .poll(() => found(page, { labels: ['purple'], keywords: ['later'] }))
    .toEqual([id]);
});

test('a virtual copy opens with the layers, never another file', async ({
  page,
}) => {
  await start(page);
  const id = await openImage(page, photo('beach.png'));
  await addLayer(page, 'layer:grain');
  const copy = await call(page, 'virtual_copy', { id });
  expect((await photos(page)).map((each) => each.photoId)).toEqual([
    id,
    copy.photoId,
  ]);
  expect(textOf(await photoOf(page, String(copy.photoId)))).toContain(
    'layer:grain',
  );
});

test('syncs only white balance to the photos chosen, each its own undo', async ({
  page,
}) => {
  await start(page);
  const a = await openImage(page, photo('a.png'));
  const b = await openImage(page, photo('b.png'));
  const c = await openImage(page, photo('c.png'));
  await addLayer(
    page,
    'layer:adjust',
    { temperature: 40, exposure: 25 },
    null,
    a,
  );
  await addLayer(page, 'layer:crop', null, null, a);
  const synced = await call(page, 'copy_to_all_photos', {
    photoId: a,
    to: [b],
    only: ['white-balance'],
  });
  expect(synced.photos).toEqual([
    expect.objectContaining({ photoId: b, changed: true }),
  ]);
  const one = textOf(await photoOf(page, b, 'layers'));
  expect(one).toContain('layer:adjust');
  expect(one).toContain('40');
  expect(one).not.toContain('layer:crop');
  expect(textOf(await photoOf(page, c))).not.toContain('layer:adjust');
  await undo(page, b);
  expect(textOf(await photoOf(page, b))).not.toContain('layer:adjust');
});

test('syncs only tone into a work in Recent without opening it; its crop stays its own', async ({
  page,
}) => {
  await start(page);
  const a = await newCanvas(page, 200, 100, '#808080', 'Source');
  const b = await newCanvas(page, 200, 100, '#808080', 'Kept');
  await addLayer(page, 'layer:vignette', null, null, b);
  await addLayer(
    page,
    'layer:adjust',
    { contrast: 30, exposure: 20, temperature: 15 },
    null,
    a,
  );
  await addLayer(page, 'layer:crop', null, null, a);
  await call(page, 'close_photo', { photoId: b });

  // Changes a saved work at once, with no undo: not when only proposing.
  const asked = await refused(
    page,
    'copy_to_all_photos',
    {
      photoId: a,
      to: [b],
      only: ['tone'],
      action: null,
    },
    'propose',
  );
  expect(asked).toContain('permission');
  const synced = await call(page, 'copy_to_all_photos', {
    photoId: a,
    to: [b],
    only: ['tone'],
    action: null,
  });
  expect(synced).toMatchObject({
    photos: [],
    works: [{ workId: b, changed: true }],
  });
  expect((await photos(page)).map((each) => each.photoId)).toEqual([a]);

  await call(page, 'open_recent', { workId: b });
  const kept = textOf(await photoOf(page, b, 'layers'));
  expect(kept).toContain('layer:adjust');
  expect(kept).toContain('"contrast":30');
  expect(kept).toContain('"exposure":20');
  // White balance and the crop weren't chosen; its own vignette stays.
  expect(kept).not.toContain('"temperature":15');
  expect(kept).not.toContain('layer:crop');
  expect(kept).toContain('layer:vignette');
});

test('a develop preset kept from one photo goes on another and a work in Recent, half way', async ({
  page,
}) => {
  await start(page);
  const a = await newCanvas(page, 200, 100, '#808080', 'Source');
  const b = await newCanvas(page, 200, 100, '#808080', 'Open');
  const c = await newCanvas(page, 200, 100, '#808080', 'Kept');
  await addLayer(
    page,
    'layer:adjust',
    { temperature: 40, contrast: 30 },
    null,
    a,
  );
  await call(page, 'close_photo', { photoId: c });
  const saved = await call(page, 'copy_to_all_photos', {
    photoId: a,
    to: null,
    only: ['white-balance'],
    action: 'save_preset',
    preset: { name: 'Warm' },
  });
  expect(saved.presets).toEqual([{ name: 'Warm', parts: ['white-balance'] }]);
  const put = await call(page, 'copy_to_all_photos', {
    photoId: a,
    to: [b, c],
    only: null,
    action: 'apply_preset',
    preset: { name: 'Warm', amount: 50 },
  });
  expect(put).toMatchObject({
    photos: [{ photoId: b, changed: true }],
    works: [{ workId: c, changed: true }],
  });
  const open = textOf(await photoOf(page, b, 'layers'));
  expect(open).toContain('"temperature":20');
  expect(open).not.toContain('"contrast":30');
  // One undo takes it off.
  await undo(page, b);
  expect(textOf(await photoOf(page, b))).not.toContain('layer:adjust');

  await call(page, 'open_recent', { workId: c });
  expect(textOf(await photoOf(page, c, 'layers'))).toContain(
    '"temperature":20',
  );
  // Kept on the device: listed after a reload.
  await start(page);
  const listed = await call(page, 'copy_to_all_photos', {
    photoId: null,
    to: null,
    only: null,
    action: 'list_presets',
    preset: null,
  });
  expect(listed.presets).toEqual([{ name: 'Warm', parts: ['white-balance'] }]);
});

test('a metadata preset is kept on the device and said of photos at once', async ({
  page,
}) => {
  await start(page);
  await call(page, 'metadata_presets', {
    action: 'save',
    name: 'Studio',
    creator: 'Sangwon',
    copyright: '© 2026 Sangwon',
    keywords: ['studio'],
  });
  // Kept on the device: there after the page loads again.
  await start(page);
  const id = await openImage(page, photo('portrait.png'));
  await call(page, 'set_metadata', {
    ...NONE,
    ids: [id],
    keywords: ['portrait'],
  });
  const applied = await call(page, 'metadata_presets', {
    action: 'apply',
    name: 'Studio',
    ids: [id],
  });
  expect(applied.changed).toEqual([id]);
  const read = await call(page, 'get_metadata', { ids: [id] }, 'ask');
  expect(read.photos).toEqual([
    expect.objectContaining({
      creator: 'Sangwon',
      copyright: '© 2026 Sangwon',
      keywords: ['portrait', 'studio'],
    }),
  ]);
});

test('the Keyword List finds a photo by what its keyword is under, and the export says the path', async ({
  page,
}) => {
  await start(page);
  await openImage(page, await jpegWithExif(page));
  const id = String((await photos(page))[0].photoId);
  await addLayer(page, 'layer:encode', { quality: 92 });
  await call(page, 'set_metadata', { ...NONE, ids: [id], keywords: ['Paris'] });
  const KEY = { parent: null, synonyms: null, private: null, rename: null };
  await call(page, 'keywords', {
    ...KEY,
    action: 'set',
    name: 'Paris',
    parent: 'Europe',
    synonyms: ['City of Light'],
  });
  await call(page, 'keywords', {
    ...KEY,
    action: 'set',
    name: 'Europe',
    parent: 'Places',
  });
  await expect.poll(() => found(page, { keywords: ['Places'] })).toEqual([id]);
  const text = (await exported(page)).bytes.toString('utf8');
  expect(text).toContain(
    '<rdf:li>Places</rdf:li><rdf:li>Europe</rdf:li><rdf:li>Paris</rdf:li><rdf:li>City of Light</rdf:li>',
  );
  expect(text).toContain('<rdf:li>Places|Europe|Paris</rdf:li>');
  // Listed: Paris, Europe and Places.
  const listed = await call(page, 'keywords', {
    ...KEY,
    action: 'list',
    name: null,
  });
  expect(listed.keywords).toHaveLength(3);
});

test('the exported file carries the title, creator and copyright, never the camera', async ({
  page,
}) => {
  await start(page);
  await openImage(page, await jpegWithExif(page));
  await addLayer(page, 'layer:encode', { quality: 92 });
  await call(page, 'set_metadata', {
    ...NONE,
    ids: [String((await photos(page))[0].photoId)],
    title: 'Evening walk',
    creator: 'Sangwon',
    copyright: '© 2026 Sangwon',
    keywords: ['trip'],
  });
  const file = await exported(page);
  expect(file.mimeType).toBe('image/jpeg');
  const text = file.bytes.toString('utf8');
  expect(text).toContain('Evening walk');
  expect(text).toContain('© 2026 Sangwon');
  expect(text).toContain('<rdf:li>trip</rdf:li>');
  expect(file.bytes.includes(Buffer.from('Pixel Test', 'latin1'))).toBe(false);
});

test('stacks photos taken together, kept after a reload', async ({ page }) => {
  await start(page);
  const trip = await openImage(page, await jpegWithExif(page));
  const burst = await openImage(page, await jpegWithExif(page, 'burst.jpg'));
  const plain = await openImage(page, photo('plain.png'));
  await expect.poll(async () => (await found(page, null)).length).toBe(3);
  const STACKS = { stackId: null, workIds: null, seconds: null };
  const auto = await call(page, 'stacks', {
    ...STACKS,
    action: 'auto',
    seconds: 5,
  });
  // Taken the same second; the plain one says no time.
  const [stack] = auto.stacks as { stackId: string; workIds: string[] }[];
  expect(auto.made).toEqual([stack.stackId]);
  expect([...stack.workIds].sort()).toEqual([trip, burst].sort());
  await call(page, 'stacks', { ...STACKS, action: 'top', workIds: [burst] });

  await start(page);
  const kept = await call(page, 'stacks', { ...STACKS, action: 'list' }, 'ask');
  expect(kept.stacks).toEqual([
    { stackId: stack.stackId, workIds: [burst, trip] },
  ]);
  await call(page, 'stacks', {
    ...STACKS,
    action: 'stack',
    workIds: [plain, trip],
  });
  const joined = await call(
    page,
    'stacks',
    { ...STACKS, action: 'list' },
    'ask',
  );
  expect(joined.stacks).toMatchObject([{ workIds: [plain, trip, burst] }]);
});

test('a tracklog places a photo by when it was taken; found near there', async ({
  page,
}) => {
  await start(page);
  const trip = await openImage(page, await jpegWithExif(page));
  const plain = await openImage(page, photo('plain.png'));
  await expect.poll(async () => (await found(page, null)).length).toBe(2);
  // Taken 18:35:12 on a clock 9 hours ahead of UTC: 09:35:12 UTC.
  const gpx = `<?xml version="1.0"?><gpx version="1.1"><trk><trkseg>
    <trkpt lat="37.0" lon="127.0"><time>2026-09-29T09:30:00Z</time></trkpt>
    <trkpt lat="37.2" lon="127.2"><time>2026-09-29T09:40:24Z</time></trkpt>
  </trkseg></trk></gpx>`;
  const tagged = await call(page, 'geotag', {
    gpx,
    offsetMinutes: 540,
    workIds: null,
    replace: true,
  });
  expect(tagged.placed).toEqual([
    { workId: trip, latitude: 37.1, longitude: 127.1 },
  ]);
  expect(
    await found(page, { near: { latitude: 37.1, longitude: 127.1, km: 1 } }),
  ).toEqual([trip]);
  expect(
    await found(page, { near: { latitude: 35.18, longitude: 129.08, km: 50 } }),
  ).toEqual([]);
  // Said by hand, over the track's.
  await call(page, 'set_metadata', {
    ...NONE,
    ids: [plain],
    location: { latitude: 35.18, longitude: 129.08 },
  });
  expect(
    await found(page, { near: { latitude: 35.18, longitude: 129.08, km: 50 } }),
  ).toEqual([plain]);
});

test('photos import into Recent with a preset and keywords, none opened, a duplicate left out', async ({
  page,
}) => {
  await start(page);
  const source = await newCanvas(page, 200, 100, '#808080', 'Source');
  await addLayer(page, 'layer:adjust', { temperature: 40 }, null, source);
  await call(page, 'copy_to_all_photos', {
    photoId: source,
    to: null,
    only: ['white-balance'],
    action: 'save_preset',
    preset: { name: 'Warm' },
  });
  const file = photo('IMG_0412.png');
  const bring = {
    files: [
      {
        name: file.name,
        mimeType: file.mimeType,
        data: file.buffer.toString('base64'),
      },
    ],
    preset: 'Warm',
    amount: null,
    addKeywords: ['trip'],
    creator: null,
    copyright: '© 2026 Toollyst',
    rating: null,
    duplicates: null,
  };
  const done = await call(page, 'import_photos', bring);
  const [imported] = done.imported as { workId: string; name: string }[];
  expect(imported.name).toBe('IMG_0412.png');
  // Not opened: only the source is open.
  expect((await photos(page)).map((each) => each.photoId)).toEqual([source]);
  expect(await found(page, { keywords: ['trip'] })).toEqual([imported.workId]);
  const said = await call(
    page,
    'get_metadata',
    { ids: [imported.workId] },
    'ask',
  );
  expect(said.photos).toEqual([
    expect.objectContaining({
      copyright: '© 2026 Toollyst',
      keywords: ['trip'],
    }),
  ]);
  // The same file again: left out.
  const again = await call(page, 'import_photos', bring);
  expect(again).toEqual({ imported: [], duplicates: ['IMG_0412.png'] });
  // The preset came with it: an edited work.
  expect(await found(page, { edited: true })).toContain(imported.workId);
});
