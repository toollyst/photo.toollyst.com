// Lightroom's library as tools: rating, flags, labels and keywords on
// photos open or kept, their metadata, finding them, collections,
// snapshots, virtual copies and syncing chosen settings.

import type { JsonObject, Mode } from '@photo/director-mcp';
import { describe, expect, test } from 'vitest';

import { createMemoryWindow, type MemoryWindow } from '../../testing';
import { connectAgent } from '../connect';

async function connect(window: MemoryWindow, mode: Mode = 'propose') {
  const agent = await connectAgent(window, mode);
  return { ...agent, call: agent.attempt };
}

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

type Listed = { works: (JsonObject & { workId: string })[] };

const workIds = (data: JsonObject) =>
  (data as unknown as Listed).works.map((work) => work.workId);

const toolsOf = (window: MemoryWindow, photoId: string) =>
  (window.drafts.get(photoId) ?? window.committed.get(photoId))?.steps.map(
    (step) => step.toolId,
  );

describe('saying something about photos', () => {
  test('rates, flags, labels and tags open photos and kept works alike', async () => {
    const window = createMemoryWindow();
    const { call } = await connect(window);
    const { data } = await call('set_metadata', {
      ...NONE,
      ids: ['beach.jpg', 'work-menu', 'nothing'],
      rating: 4,
      flag: 'pick',
      label: 'green',
      addKeywords: ['spring'],
      copyright: '© 2026 Sangwon',
    });
    expect(data).toMatchObject({
      changed: ['beach.jpg', 'work-menu'],
      missing: ['nothing'],
    });
    expect(window.info.get('beach.jpg')).toMatchObject({
      rating: 4,
      flag: 'pick',
      label: 'green',
      keywords: ['spring'],
      copyright: '© 2026 Sangwon',
    });
    // Not an edit: nothing proposed, nothing taken.
    expect(window.taken).toEqual([]);
    const off = await call('set_metadata', {
      ...NONE,
      ids: ['work-menu'],
      flag: 'none',
      label: 'none',
      removeKeywords: ['SPRING'],
    });
    expect(off.data).toMatchObject({ changed: ['work-menu'] });
    const menu = window.recent.find((each) => each.id === 'work-menu');
    expect(menu?.info).toMatchObject({
      rating: 4,
      flag: null,
      label: null,
      keywords: [],
    });
    const nothing = await call('set_metadata', { ...NONE, ids: ['work-menu'] });
    expect(nothing.result.isError).toBe(true);
  });

  test('needs more than looking', async () => {
    const { call } = await connect(createMemoryWindow(), 'ask');
    const refused = await call('set_metadata', {
      ...NONE,
      ids: ['beach.jpg'],
      rating: 5,
    });
    expect(refused.text).toContain('Not allowed');
  });

  test('reads what is said and what the file says, only what is set', async () => {
    const window = createMemoryWindow();
    window.files.set('beach.jpg', { camera: 'Apple iPhone 17 Pro', iso: 50 });
    window.focus.set('beach.jpg', {
      places: [{ x: 0.33333, y: 0.5, width: 0.05, height: 0.1 }],
      sure: true,
    });
    const { call } = await connect(window, 'ask');
    const { data } = await call('get_metadata', {
      ids: ['work-rooftop', 'beach.jpg', 'gone'],
    });
    expect(data.photos).toEqual([
      {
        id: 'work-rooftop',
        name: 'rooftop.jpg',
        rating: 5,
        flag: 'pick',
        label: 'red',
        keywords: ['city', 'night'],
        file: {
          camera: 'FUJIFILM X-T5',
          lens: 'XF23mmF1.4 R LM WR',
          iso: 400,
          taken: '2026-09-29T18:35:12',
          gps: { latitude: 37.5, longitude: 127 },
        },
      },
      {
        id: 'beach.jpg',
        name: 'beach.jpg',
        file: { camera: 'Apple iPhone 17 Pro', iso: 50 },
        focus: {
          places: [{ x: 0.333, y: 0.5, width: 0.05, height: 0.1 }],
          sure: true,
        },
      },
      { id: 'gone', missing: true },
    ]);
  });
});

describe('finding photos', () => {
  test('list_recent finds by a filter, and says stars, flags and labels', async () => {
    const { call } = await connect(createMemoryWindow(), 'ask');
    const all = await call('list_recent', { name: null, limit: null });
    expect((all.data as unknown as Listed).works[0]).toMatchObject({
      workId: 'work-rooftop',
      rating: 5,
      flag: 'pick',
      label: 'red',
      keywords: ['city', 'night'],
    });
    const find = async (filter: JsonObject) =>
      workIds(
        (await call('list_recent', { name: null, limit: null, filter })).data,
      );
    expect(await find({ minRating: 2 })).toEqual(['work-rooftop', 'work-menu']);
    expect(await find({ flags: ['reject'] })).toEqual(['work-pasted']);
    expect(
      await find({ labels: ['blue'], minRating: 5, match: 'any' }),
    ).toEqual(['work-rooftop', 'work-menu']);
    expect(await find({ keywords: ['NIGHT'] })).toEqual(['work-rooftop']);
    expect(await find({ edited: false })).toEqual(['work-pasted']);
    expect(await find({ camera: 'fujifilm' })).toEqual(['work-rooftop']);
    expect(
      await find({ takenFrom: '2026-09-29', takenTo: '2026-09-29' }),
    ).toEqual(['work-rooftop']);
    expect(await find({ editedWithinDays: 2 })).toEqual(['work-rooftop']);
    const wrong = await call('list_recent', {
      name: null,
      limit: null,
      filter: { takenFrom: 'yesterday' },
    });
    expect(wrong.result.isError).toBe(true);
  });
});

describe('places', () => {
  test('a place said over the file’s, found near it; a tracklog places photos by time', async () => {
    const window = createMemoryWindow();
    const { call } = await connect(window, 'auto');
    const find = async (filter: JsonObject) =>
      workIds(
        (await call('list_recent', { name: null, limit: null, filter })).data,
      );
    // Its file says Seoul.
    expect(
      await find({ near: { latitude: 37.5, longitude: 127, km: 5 } }),
    ).toEqual(['work-rooftop']);
    expect(await find({ located: true })).toEqual(['work-rooftop']);
    await call('set_metadata', {
      ...NONE,
      ids: ['work-rooftop'],
      location: { latitude: 35.18, longitude: 129.08 },
    });
    expect(
      await find({ near: { latitude: 35.1796, longitude: 129.0756, km: 5 } }),
    ).toEqual(['work-rooftop']);
    const read = await call('get_metadata', { ids: ['work-rooftop'] });
    expect(JSON.stringify(read.data)).toContain('"location"');

    // 18:35:12 in Korea is 09:35:12 UTC: halfway along the track.
    const gpx = `<gpx><trk><trkseg>
      <trkpt lat="37.0" lon="127.0"><time>2026-09-29T09:30:00Z</time></trkpt>
      <trkpt lat="37.2" lon="127.2"><time>2026-09-29T09:40:24Z</time></trkpt>
    </trkseg></trk></gpx>`;
    const kept = await call('geotag', {
      gpx,
      offsetMinutes: 540,
      workIds: null,
      replace: null,
    });
    // Placed by the person already: left.
    expect(kept.data.placed).toEqual([]);
    const placed = await call('geotag', {
      gpx,
      offsetMinutes: 540,
      workIds: ['work-rooftop'],
      replace: true,
    });
    expect(placed.data.placed).toEqual([
      { workId: 'work-rooftop', latitude: 37.1, longitude: 127.1 },
    ]);
    // The clock where the track was, when none is said.
    const guessed = await call('geotag', {
      gpx,
      offsetMinutes: null,
      workIds: ['work-rooftop'],
      replace: true,
    });
    expect(guessed.data).toMatchObject({
      offsetMinutes: 540,
      placed: [{ latitude: 37.1, longitude: 127.1 }],
    });
    const none = await call('set_metadata', {
      ...NONE,
      ids: ['work-rooftop'],
      location: 'none',
    });
    expect(none.data.changed).toEqual(['work-rooftop']);
    expect(
      window.recent.find((work) => work.id === 'work-rooftop')?.info.location,
    ).toBeUndefined();
    const empty = await call('geotag', {
      gpx: '<gpx/>',
      offsetMinutes: null,
      workIds: null,
      replace: null,
    });
    expect(empty.result.isError).toBe(true);
  });
});

describe('where photos were taken, kept from the agent (RT-172)', () => {
  const SEOUL = { latitude: 37.5, longitude: 127, km: 5 };

  test('read, found by and placed while the person shares it', async () => {
    const window = createMemoryWindow();
    window.info.set('beach.jpg', {
      rating: 0,
      flag: null,
      label: null,
      keywords: [],
      title: null,
      caption: null,
      creator: null,
      copyright: null,
      location: { latitude: 35.18, longitude: 129.08 },
    });
    const { call } = await connectAgent(window, 'auto');
    const read = await call('get_metadata', {
      ids: ['work-rooftop', 'beach.jpg'],
    });
    expect(read.data.photos[0].file.gps).toEqual({
      latitude: 37.5,
      longitude: 127,
    });
    expect(read.data.photos[1].location).toEqual({
      latitude: 35.18,
      longitude: 129.08,
    });
    const near = await call('list_recent', {
      name: null,
      limit: null,
      filter: { near: SEOUL },
    });
    expect(workIds(near.data)).toEqual(['work-rooftop']);
  });

  test('turned off: none in what it reads, and nothing found by place', async () => {
    const window = createMemoryWindow();
    window.shareLocation_ = false;
    const rooftop = window.recent.find((work) => work.id === 'work-rooftop');
    if (rooftop) {
      rooftop.info = {
        ...rooftop.info,
        location: { latitude: 35.18, longitude: 129.08 },
      };
    }
    const { call, attempt } = await connectAgent(window, 'auto');
    const read = await call('get_metadata', { ids: ['work-rooftop'] });
    // The rest of what its file says is still told.
    expect(read.data.photos[0].file).toMatchObject({ camera: 'FUJIFILM X-T5' });
    const all = await call('list_recent', { name: null, limit: null });
    for (const text of [read.text, all.text]) {
      expect(text).not.toMatch(/gps|location|latitude|longitude/);
    }
    for (const filter of [{ near: SEOUL }, { located: true }] as JsonObject[]) {
      const found = await attempt('list_recent', {
        name: null,
        limit: null,
        filter,
      });
      expect(found.result.isError).toBe(true);
      expect(found.text).toContain('Settings › AI');
    }
    const smart = await attempt('collection', {
      action: 'create',
      collectionId: null,
      name: 'Seoul',
      workIds: null,
      filter: { near: SEOUL },
    });
    expect(smart.result.isError).toBe(true);
    // One the person made by place: listed, but not which photos it finds.
    window.collections_ = [
      { id: 'seoul', name: 'Seoul', smart: { near: SEOUL, minRating: 1 } },
    ];
    const listed = await call('list_collections', {});
    expect(listed.data.collections).toEqual([
      expect.objectContaining({ name: 'Seoul', smart: { minRating: 1 } }),
    ]);
    expect(listed.data.collections[0].works).toBeUndefined();
    expect(listed.text).not.toMatch(/latitude|longitude/);
    const inIt = await attempt('list_recent', {
      name: null,
      limit: null,
      collection: 'seoul',
    });
    expect(inIt.result.isError).toBe(true);
    const placed = await attempt('geotag', {
      gpx: '<gpx/>',
      offsetMinutes: null,
      workIds: null,
      replace: null,
    });
    expect(placed.result.isError).toBe(true);
    expect(placed.text).toContain('Settings › AI');
    // From its next call on, as the person turns it on again.
    window.shareLocation_ = true;
    const again = await call('get_metadata', { ids: ['work-rooftop'] });
    expect(again.data.photos[0].location).toEqual({
      latitude: 35.18,
      longitude: 129.08,
    });
  });

  test('a script reads the same as a call', async () => {
    const window = createMemoryWindow();
    window.shareLocation_ = false;
    const { run } = await connectAgent(window, 'ask');
    const ran = await run(
      'return (await photo.getMetadata({ ids: ["work-rooftop"] })).photos[0].file;',
    );
    expect(ran.text).toContain('FUJIFILM');
    expect(ran.text).not.toMatch(/gps|latitude/);
  });
});

describe('collections', () => {
  test('by hand and smart, listed with their photos, and found by list_recent', async () => {
    const window = createMemoryWindow();
    const { call } = await connect(window);
    const made = await call('collection', {
      action: 'create',
      collectionId: null,
      name: 'Portfolio',
      workIds: ['work-menu'],
      filter: null,
    });
    expect(made.data).toMatchObject({
      name: 'Portfolio',
      works: ['work-menu'],
    });
    const portfolio = String(made.data.collectionId);
    const smart = await call('collection', {
      action: 'create',
      collectionId: null,
      name: 'Picks',
      workIds: null,
      filter: { flags: ['pick'], takenFrom: '2026-01-01' },
    });
    expect(smart.data).toMatchObject({
      name: 'Picks',
      smart: { flags: ['pick'], takenFrom: '2026-01-01' },
      works: ['work-rooftop'],
    });
    await call('collection', {
      action: 'add',
      collectionId: portfolio,
      name: null,
      workIds: ['work-rooftop'],
      filter: null,
    });
    const listed = await call('list_collections', {});
    expect(listed.data.collections).toEqual([
      {
        collectionId: portfolio,
        name: 'Portfolio',
        works: ['work-menu', 'work-rooftop'],
      },
      expect.objectContaining({ name: 'Picks', works: ['work-rooftop'] }),
    ]);
    const inIt = await call('list_recent', {
      name: null,
      limit: null,
      collection: portfolio,
    });
    expect(workIds(inIt.data)).toEqual(['work-rooftop', 'work-menu']);

    const intoSmart = await call('collection', {
      action: 'add',
      collectionId: String(smart.data.collectionId),
      name: null,
      workIds: ['work-menu'],
      filter: null,
    });
    expect(intoSmart.text).toContain('smart');
    await call('collection', {
      action: 'rename',
      collectionId: portfolio,
      name: 'Best',
      workIds: null,
      filter: null,
    });
    const removed = await call('collection', {
      action: 'remove',
      collectionId: portfolio,
      name: null,
      workIds: null,
      filter: null,
    });
    expect(removed.data).toEqual({ collectionId: portfolio, removed: true });
    expect(window.collections_.map((each) => each.name)).toEqual(['Picks']);
  });
});

describe('snapshots', () => {
  test('are taken and listed, and going back is an edit', async () => {
    const window = createMemoryWindow();
    const { call } = await connect(window, 'auto');
    await call('add_layer', {
      photoId: null,
      toolId: 'layer:adjust',
      values: { exposure: 20 },
      layerId: null,
    });
    const taken = await call('snapshots', {
      photoId: null,
      action: 'take',
      snapshotId: null,
      name: null,
    });
    expect(taken.data).toMatchObject({
      photoId: 'beach.jpg',
      snapshots: [{ name: 'Snapshot 1', layers: 1 }],
    });
    await call('add_layer', {
      photoId: null,
      toolId: 'layer:grain',
      values: null,
      layerId: null,
    });
    expect(toolsOf(window, 'beach.jpg')).toEqual([
      'layer:adjust',
      'layer:grain',
    ]);
    const back = await call('snapshots', {
      photoId: null,
      action: 'restore',
      snapshotId: String(taken.data.snapshotId),
      name: null,
    });
    expect(back.data).toMatchObject({
      changed: true,
      did: 'Go back to Snapshot 1',
    });
    expect(toolsOf(window, 'beach.jpg')).toEqual(['layer:adjust']);
    const renamed = await call('snapshots', {
      photoId: null,
      action: 'rename',
      snapshotId: String(taken.data.snapshotId),
      name: 'Warm',
    });
    expect(renamed.data.snapshots).toEqual([
      expect.objectContaining({ name: 'Warm' }),
    ]);
    const gone = await call('snapshots', {
      photoId: null,
      action: 'remove',
      snapshotId: String(taken.data.snapshotId),
      name: null,
    });
    expect(gone.data.snapshots).toEqual([]);
  });

  test('have no cap: each goes back exactly, and removing one keeps the rest', async () => {
    const window = createMemoryWindow();
    const { call } = await connect(window, 'auto');
    const ids: string[] = [];
    for (let n = 0; n < 120; n++) {
      if (n % 2 === 0) {
        await call('add_layer', {
          photoId: null,
          toolId: 'layer:grain',
          values: null,
          layerId: null,
        });
      }
      const taken = await call('snapshots', {
        photoId: null,
        action: 'take',
        snapshotId: null,
        name: null,
      });
      ids.push(String(taken.data.snapshotId));
    }
    // Past 50, a call says only what it touched, and how many there are.
    const taken = await call('snapshots', {
      photoId: null,
      action: 'rename',
      snapshotId: ids[119],
      name: 'Last',
    });
    expect(taken.data).toMatchObject({
      count: 120,
      snapshots: [{ snapshotId: ids[119], name: 'Last', layers: 60 }],
    });
    const gone = await call('snapshots', {
      photoId: null,
      action: 'remove',
      snapshotId: ids[50],
      name: null,
    });
    expect(gone.data).toEqual({
      photoId: 'beach.jpg',
      count: 119,
      snapshots: [],
    });
    // "list" pages them.
    const first = await call('snapshots', {
      photoId: null,
      action: 'list',
      snapshotId: null,
      name: null,
    });
    const page = first.data.snapshots as { name: string; layers: number }[];
    expect(page).toHaveLength(50);
    expect(page[0]).toMatchObject({ name: 'Snapshot 1', layers: 1 });
    expect(first.data).toMatchObject({ count: 119, next: ids[49] });
    const rest = await call('snapshots', {
      photoId: null,
      action: 'list',
      snapshotId: null,
      name: null,
      after: ids[49],
      limit: 100,
    });
    const listed = rest.data.snapshots as { name: string; layers: number }[];
    expect(listed).toHaveLength(69);
    expect(listed[0]).toMatchObject({ name: 'Snapshot 52', layers: 26 });
    expect(listed[68]).toMatchObject({ name: 'Last', layers: 60 });
    expect(rest.data.next).toBeNull();
    // A page after one that isn't there is said, never page 1 again (RT-141).
    const lost = await call('snapshots', {
      photoId: null,
      action: 'list',
      snapshotId: null,
      name: null,
      after: ids[50],
      limit: null,
    });
    expect(lost.result.isError).toBe(true);
    expect(lost.text).toMatch(/no snapshot/i);
    const back = await call('snapshots', {
      photoId: null,
      action: 'restore',
      snapshotId: ids[2],
      name: null,
    });
    expect(back.data).toMatchObject({ changed: true });
    expect(toolsOf(window, 'beach.jpg')).toEqual([
      'layer:grain',
      'layer:grain',
    ]);
  }, 60_000);

  test('suggesting changes never renames or removes one: that is for direct changes (RT-119)', async () => {
    const window = createMemoryWindow();
    const { call } = await connect(window, 'propose');
    const taken = await call('snapshots', {
      photoId: null,
      action: 'take',
      snapshotId: null,
      name: 'Kept',
    });
    const snapshotId = String(taken.data.snapshotId);
    for (const action of ['rename', 'remove']) {
      const refused = await call('snapshots', {
        photoId: null,
        action,
        snapshotId,
        name: 'Other',
      });
      expect(refused.result.isError).toBe(true);
    }
    const listed = await call('snapshots', {
      photoId: null,
      action: 'list',
      snapshotId: null,
      name: null,
    });
    expect(listed.data.snapshots).toEqual([
      expect.objectContaining({ snapshotId, name: 'Kept' }),
    ]);
  });

  test('paint is the History Brush: a snapshot painted back on a layer on top', async () => {
    const window = createMemoryWindow();
    const { call } = await connect(window, 'auto');
    const taken = await call('snapshots', {
      photoId: null,
      action: 'take',
      snapshotId: null,
      name: null,
    });
    await call('add_layer', {
      photoId: null,
      toolId: 'layer:grain',
      values: null,
      layerId: null,
    });
    const none = await call('snapshots', {
      photoId: null,
      action: 'paint',
      snapshotId: String(taken.data.snapshotId),
      name: null,
    });
    expect(none.text).toBe('paint takes strokes.');
    const painted = await call('snapshots', {
      photoId: null,
      action: 'paint',
      snapshotId: String(taken.data.snapshotId),
      name: null,
      strokes: [{ points: [0.2, 0.5, 0.8, 0.5], size: 10 }],
    });
    expect(painted.data).toMatchObject({ changed: true });
    expect(toolsOf(window, 'beach.jpg')).toEqual([
      'layer:grain',
      'layer:bitmap',
    ]);
    const layer = window.committed.get('beach.jpg')?.steps.at(-1);
    expect(layer?.values).toMatchObject({
      mask: 'brush',
      maskStrokes: [{ erase: false, size: 10, soft: 50 }],
    });
    // As opened: no snapshot.
    const opened = await call('snapshots', {
      photoId: null,
      action: 'paint',
      snapshotId: null,
      name: null,
      strokes: [{ points: [0.5, 0.5], size: 5, erase: true }],
    });
    expect(opened.data.stepId).toBeTruthy();
  });
});

describe('metadata presets', () => {
  test('keep what is often said by name and say it of photos', async () => {
    const window = createMemoryWindow();
    const { call } = await connect(window);
    const saved = await call('metadata_presets', {
      action: 'save',
      name: 'Studio',
      creator: 'Sangwon',
      copyright: '© 2026 Sangwon',
      keywords: ['studio'],
    });
    expect(saved.data).toEqual({
      presets: [
        {
          name: 'Studio',
          creator: 'Sangwon',
          copyright: '© 2026 Sangwon',
          addKeywords: ['studio'],
        },
      ],
    });
    const applied = await call('metadata_presets', {
      action: 'apply',
      name: 'studio',
      ids: ['beach.jpg', 'work-rooftop'],
    });
    expect(applied.data).toEqual({ changed: ['beach.jpg', 'work-rooftop'] });
    expect(window.info.get('beach.jpg')).toMatchObject({
      creator: 'Sangwon',
      keywords: ['studio'],
    });
    // Added to what a photo has.
    expect(
      window.recent.find((work) => work.id === 'work-rooftop')?.info.keywords,
    ).toEqual(['city', 'night', 'studio']);
    const empty = await call('metadata_presets', {
      action: 'save',
      name: 'Nothing',
    });
    expect(empty.text).toContain('A preset says something');
    const gone = await call('metadata_presets', {
      action: 'remove',
      name: 'Studio',
    });
    expect(gone.data).toEqual({ presets: [] });
  });
});

describe('the Keyword List', () => {
  test('puts keywords under others; list_recent finds by what is under and by synonyms', async () => {
    const window = createMemoryWindow();
    const { call } = await connect(window);
    const KEY = { parent: null, synonyms: null, private: null, rename: null };
    const set = await call('keywords', {
      ...KEY,
      action: 'set',
      name: 'night',
      parent: 'Time of day',
      synonyms: ['evening'],
    });
    expect(set.data).toEqual({
      keywords: [
        { path: 'Time of day › night', synonyms: ['evening'] },
        { path: 'Time of day' },
      ],
    });
    const find = async (filter: JsonObject) =>
      workIds(
        (await call('list_recent', { name: null, limit: null, filter })).data,
      );
    expect(await find({ keywords: ['time of day'] })).toEqual(['work-rooftop']);
    expect(await find({ keywords: ['Evening'] })).toEqual(['work-rooftop']);
    // Not under itself.
    const loop = await call('keywords', {
      ...KEY,
      action: 'set',
      name: 'Time of day',
      parent: 'night',
    });
    expect(loop.text).toContain('Nothing changed');
    // A new name is the photos' too.
    await call('keywords', {
      ...KEY,
      action: 'set',
      name: 'city',
      rename: 'Urban',
    });
    expect(
      window.recent.find((work) => work.id === 'work-rooftop')?.info.keywords,
    ).toEqual(['Urban', 'night']);
    const removed = await call('keywords', {
      ...KEY,
      action: 'remove',
      name: 'Time of day',
    });
    expect(removed.data.keywords).toEqual([
      { path: 'night', synonyms: ['evening'] },
      { path: 'Urban' },
    ]);
  });
});

test('folders are watched, changed and let go', async () => {
  const window = createMemoryWindow();
  const { call } = await connect(window);
  expect((await call('watch_folder', { action: 'list' })).data).toEqual({
    folders: [],
  });
  const { id } = (
    await call('watch_folder', {
      action: 'add',
      keywords: ['scan'],
      preset: 'Soft',
    })
  ).data as unknown as { id: string };
  const changed = await call('watch_folder', {
    action: 'change',
    id,
    preset: '',
    subfolders: false,
  });
  expect(changed.data).toEqual({
    folders: [
      { id, folder: 'inbox', subfolders: false, keywords: ['scan'], cameIn: 0 },
    ],
  });
  await call('watch_folder', { action: 'stop', id });
  expect(window.watched_).toEqual([]);
  const again = await call('watch_folder', { action: 'stop', id });
  expect(again.result.isError).toBe(true);
});

describe('virtual copies', () => {
  test('of an open photo open; of a kept work go to Recent', async () => {
    const window = createMemoryWindow();
    const { call } = await connect(window);
    const open = await call('virtual_copy', { id: 'beach.jpg' });
    expect(open.data).toEqual({ photoId: 'beach.jpg copy' });
    const kept = await call('virtual_copy', { id: 'work-rooftop' });
    expect(kept.data).toEqual({ workId: 'work-rooftop-copy', open: false });
  });

  test('of a scan are the photos on it: found, split, or at boxes given', async () => {
    const { call } = await connect(createMemoryWindow());
    const id = 'work-rooftop';
    const found = [
      { x: 0.1, y: 0.1, width: 0.3, height: 0.35, turn: 2.35 },
      { x: 0.55, y: 0.5, width: 0.4, height: 0.3, turn: -4 },
    ];
    expect((await call('virtual_copy', { id, scan: 'find' })).data).toEqual({
      found,
    });
    expect((await call('virtual_copy', { id, scan: 'split' })).data).toEqual({
      workIds: [`${id}-1`, `${id}-2`],
      found,
    });
    expect((await call('virtual_copy', { id, scan: [found[0]] })).data).toEqual(
      { workIds: [`${id}-1`] },
    );
  });
});

test('a work is kept small too, and let go', async () => {
  const window = createMemoryWindow();
  const { call } = await connect(window);
  const id = 'work-rooftop';
  const kept = await call('virtual_copy', { id, small: 'keep' });
  expect(kept.data).toEqual({ workId: id, small: true });
  expect([...window.small_]).toEqual([id]);
  await call('virtual_copy', { id, small: 'remove' });
  expect([...window.small_]).toEqual([]);
  const none = await call('virtual_copy', { id: 'nobody', small: 'keep' });
  expect(none.result.isError).toBe(true);
});

describe('a library’s file', () => {
  const type = 'application/vnd.toollyst.photos+zip';

  test('of works, or of all of Recent, handed over and saved for the person', async () => {
    const window = createMemoryWindow();
    const { call } = await connect(window);
    const made = await call('export_photos', {
      photoIds: ['work-rooftop'],
      library: true,
      preset: null,
      settings: null,
      save: true,
    });
    expect(made.result.isError).toBeFalsy();
    expect(made.result.content[0]).toMatchObject({
      resource: { mimeType: type },
    });
    expect(window.libraries_).toEqual([{ ids: ['work-rooftop'], save: true }]);
  });

  test('comes in beside the photos it is brought with', async () => {
    const window = createMemoryWindow();
    const { call } = await connect(window);
    const done = await call('import_photos', {
      files: [
        { name: 'x.toollyst-photos', mimeType: type, data: 'UEsDBA==' },
        { name: 'new.jpg', mimeType: 'image/jpeg', data: '/9j/4AAQ' },
      ],
      preset: null,
      amount: null,
      duplicates: null,
    });
    expect(done.data).toMatchObject({
      libraries: [{ came: ['a'], same: 1, missing: ['a'] }],
      imported: [{ name: 'new.jpg' }],
    });
    expect(window.libraries_).toEqual(['x.toollyst-photos']);
  });
});

describe('syncing settings', () => {
  test('copies only the parts chosen, to the photos chosen', async () => {
    const window = createMemoryWindow(['a.jpg', 'b.jpg', 'c.jpg']);
    const { call } = await connect(window, 'auto');
    for (const [toolId, values] of [
      ['layer:adjust', { temperature: 30, exposure: 20 }],
      ['layer:crop', null],
    ] as const) {
      await call('add_layer', {
        photoId: 'a.jpg',
        toolId,
        values,
        layerId: null,
      });
    }
    const { data } = await call('copy_to_all_photos', {
      photoId: 'a.jpg',
      to: ['b.jpg'],
      only: ['white-balance'],
    });
    expect(data.photos).toEqual([
      { photoId: 'b.jpg', changed: true, proposed: false },
    ]);
    expect(toolsOf(window, 'b.jpg')).toEqual(['layer:adjust']);
    expect(window.committed.get('b.jpg')?.steps[0].values).toMatchObject({
      temperature: 30,
      exposure: 0,
    });
    expect(toolsOf(window, 'c.jpg')).toEqual([]);
    const wrong = await call('copy_to_all_photos', {
      photoId: 'a.jpg',
      to: ['z.jpg'],
      only: null,
    });
    expect(wrong.text).toContain('no open photo z.jpg');
  });

  test('syncs into works in Recent that aren’t open, with permission to change them', async () => {
    const window = createMemoryWindow(['a.jpg', 'b.jpg']);
    const proposing = await connect(window);
    const refused = await proposing.call('copy_to_all_photos', {
      photoId: 'a.jpg',
      to: ['work-rooftop'],
      only: ['tone'],
    });
    expect(refused.text).toContain('permission');
    expect(window.syncedWorks).toEqual([]);

    const { call } = await connect(window, 'auto');
    await call('add_layer', {
      photoId: 'a.jpg',
      toolId: 'layer:adjust',
      values: { contrast: 25 },
      layerId: null,
    });
    const { data } = await call('copy_to_all_photos', {
      photoId: 'a.jpg',
      to: ['b.jpg', 'work-rooftop', 'work-gone'],
      only: ['tone'],
    });
    expect(data).toMatchObject({
      from: 'a.jpg',
      photos: [{ photoId: 'b.jpg', changed: true, proposed: false }],
      works: [{ workId: 'work-rooftop', changed: true }],
      missing: ['work-gone'],
    });
    expect(window.syncedWorks).toEqual([
      {
        from: 'a.jpg',
        workIds: ['work-rooftop', 'work-gone'],
        parts: ['tone'],
      },
    ]);
    // Only works alone: no open photo is needed.
    const alone = await call('copy_to_all_photos', {
      photoId: 'a.jpg',
      to: ['work-menu'],
      only: ['tone'],
    });
    expect(alone.data).toMatchObject({
      photos: [],
      works: [{ workId: 'work-menu', changed: true }],
    });
    // Copying every step stays with open photos.
    const copying = await call('copy_to_all_photos', {
      photoId: 'a.jpg',
      to: ['work-menu'],
      only: null,
    });
    expect(copying.text).toContain('no open photo work-menu');
  });

  test('keeps a develop preset and puts it on photos and works, as much as asked', async () => {
    const window = createMemoryWindow(['a.jpg', 'b.jpg']);
    const { call } = await connect(window, 'auto');
    await call('add_layer', {
      photoId: 'a.jpg',
      toolId: 'layer:adjust',
      values: { temperature: 40, contrast: 20 },
      layerId: null,
    });
    const saved = await call('copy_to_all_photos', {
      photoId: 'a.jpg',
      to: null,
      only: ['white-balance'],
      action: 'save_preset',
      preset: { name: 'Warm' },
    });
    expect(saved.data).toEqual({
      presets: [{ name: 'Warm', parts: ['white-balance'] }],
    });
    const { data } = await call('copy_to_all_photos', {
      photoId: 'a.jpg',
      to: ['b.jpg', 'work-rooftop'],
      only: null,
      action: 'apply_preset',
      preset: { name: 'warm', amount: 50 },
    });
    expect(data).toMatchObject({
      preset: 'Warm',
      photos: [{ photoId: 'b.jpg', changed: true }],
      works: [{ workId: 'work-rooftop', changed: true }],
    });
    // Half way to the preset's warmth; its contrast is not in it.
    expect(window.committed.get('b.jpg')?.steps[0].values).toMatchObject({
      temperature: 20,
      contrast: 0,
    });
    expect(window.presetsOnWorks).toEqual([
      { preset: 'Warm', workIds: ['work-rooftop'], amount: 50 },
    ]);
    const gone = await call('copy_to_all_photos', {
      photoId: null,
      to: null,
      only: null,
      action: 'remove_preset',
      preset: { name: 'Warm' },
    });
    expect(gone.data).toEqual({ presets: [] });
    const none = await call('copy_to_all_photos', {
      photoId: 'a.jpg',
      to: null,
      only: null,
      action: 'apply_preset',
      preset: { name: 'Warm' },
    });
    expect(none.text).toContain('no preset');
  });

  test('a develop preset keeps the LUT table its settings name, and says why it can’t (RT-165)', async () => {
    const window = createMemoryWindow(['a.jpg', 'b.jpg']);
    const { call, attempt } = await connect(window, 'auto');
    const table = new Blob(['float32 table']);
    // Graded through a LUT, one of the photo's own settings.
    window.committed.set('a.jpg', {
      steps: [
        {
          id: 'lut-1',
          toolId: 'layer:lut',
          values: { lut: { name: 'Film.cube', asset: 'table-1' } },
          enabled: true,
        },
      ],
      groups: {},
      selection: { kind: 'output' },
    });
    const save = {
      photoId: 'a.jpg',
      to: null,
      only: ['color'],
      action: 'save_preset',
      preset: { name: 'Film' },
    };
    // The photo doesn't have the table: nothing is kept, and the agent hears why.
    const refused = await attempt('copy_to_all_photos', save);
    expect(refused.result.isError).toBe(true);
    expect(refused.text).toContain(
      'the photo doesn’t have the file table-1 that a setting uses',
    );
    expect(window.developPresets_).toEqual([]);

    window.assets.set('table-1', table);
    await call('copy_to_all_photos', save);
    // The photo it came from lets the table go.
    window.assets.delete('table-1');
    await call('copy_to_all_photos', {
      photoId: 'b.jpg',
      to: null,
      only: null,
      action: 'apply_preset',
      preset: { name: 'Film' },
    });
    expect(window.assets.get('table-1')).toBe(table);
    expect(
      window.committed
        .get('b.jpg')
        ?.steps.find((step) => step.toolId === 'layer:lut')?.values.lut,
    ).toEqual({ name: 'Film.cube', asset: 'table-1' });
  });

  test('matches the others’ exposure to one photo’s brightness, measured', async () => {
    const window = createMemoryWindow(['a.jpg', 'b.jpg', 'c.jpg']);
    window.canvases.set('a.jpg', { width: 400, height: 300, color: '#a0a0a0' });
    window.canvases.set('b.jpg', { width: 400, height: 300, color: '#505050' });
    window.canvases.set('c.jpg', { width: 400, height: 300, color: '#e0e0e0' });
    const { call } = await connect(window);
    const { data } = await call('copy_to_all_photos', {
      photoId: 'a.jpg',
      action: 'match_exposures',
    });
    const photos = data.photos as unknown as {
      photoId: string;
      exposure: number;
      was: number;
      proposed: boolean;
    }[];
    expect(photos.map((photo) => photo.photoId)).toEqual(['b.jpg', 'c.jpg']);
    // The darker one brighter, the brighter one darker; proposed, like every edit.
    expect(photos[0].exposure).toBeGreaterThan(0);
    expect(photos[1].exposure).toBeLessThan(0);
    expect(photos.every((photo) => photo.was === 0 && photo.proposed)).toBe(
      true,
    );
    expect(toolsOf(window, 'b.jpg')).toEqual(['layer:adjust']);
    expect(window.drafts.get('b.jpg')?.steps[0].values.exposure).toBe(
      photos[0].exposure,
    );
    // Measured on the pictures, the reference once and each photo a few times.
    expect(window.measured.filter((id) => id === 'a.jpg')).toHaveLength(1);
    expect(
      window.measured.filter((id) => id === 'b.jpg').length,
    ).toBeGreaterThan(1);
  });

  test('Auto sets each photo’s own tone from its own picture, one photo alone too', async () => {
    const window = createMemoryWindow(['a.jpg', 'b.jpg']);
    window.canvases.set('a.jpg', { width: 400, height: 300, color: '#303030' });
    window.canvases.set('b.jpg', { width: 400, height: 300, color: '#d0d0d0' });
    const { call } = await connect(window);
    const one = await call('copy_to_all_photos', {
      photoId: 'a.jpg',
      action: 'auto',
    });
    const [dark] = one.data.photos as unknown as {
      photoId: string;
      set: Record<string, number>;
      proposed: boolean;
    }[];
    expect(dark).toMatchObject({ photoId: 'a.jpg', proposed: true });
    expect(dark.set.exposure).toBeGreaterThan(0);
    expect(toolsOf(window, 'a.jpg')).toEqual(['layer:adjust', 'layer:tone']);

    const both = await call('copy_to_all_photos', {
      photoId: 'a.jpg',
      to: ['a.jpg', 'b.jpg'],
      only: ['tone'],
      action: 'auto',
    });
    const photos = both.data.photos as unknown as {
      set: Record<string, number>;
    }[];
    // Each measured on its own: the bright one darker.
    expect(photos[1].set.exposure).toBeLessThan(0);
    expect(photos[1].set.temperature).toBeUndefined();
    const refused = await call('copy_to_all_photos', {
      photoId: 'a.jpg',
      only: ['crop'],
      action: 'auto',
    });
    expect(refused.text).toContain('white-balance and tone');
  });

  test('Auto leaves out a photo whose own settings changed while it was measured', async () => {
    const window = createMemoryWindow(['a.jpg', 'b.jpg']);
    window.canvases.set('a.jpg', { width: 400, height: 300, color: '#303030' });
    window.canvases.set('b.jpg', { width: 400, height: 300, color: '#303030' });
    const ports = window.ports;
    let touched = false;
    // The person brightens b.jpg by hand while the window measures it.
    window.ports = (context, photoId) => {
      const given = ports(context, photoId);
      return {
        ...given,
        measure: async (document, side) => {
          const now = window.committed.get(photoId);
          if (photoId === 'b.jpg' && now && !touched) {
            touched = true;
            window.committed.set(photoId, {
              ...now,
              steps: [
                {
                  id: 'by-hand',
                  enabled: true,
                  toolId: 'layer:adjust',
                  values: { exposure: 30 },
                },
                ...now.steps,
              ],
            });
          }
          return given.measure(document, side);
        },
      };
    };
    const { call } = await connect(window, 'auto');
    const { data } = await call('copy_to_all_photos', {
      photoId: 'a.jpg',
      to: ['a.jpg', 'b.jpg'],
      action: 'auto',
    });
    const [dark, changed] = data.photos as unknown as JsonObject[];
    expect(dark).toMatchObject({ photoId: 'a.jpg', changed: true });
    expect(changed).toEqual({
      photoId: 'b.jpg',
      skipped: expect.stringContaining('changed while it was being worked out'),
    });
    expect(window.committed.get('b.jpg')?.steps).toEqual([
      expect.objectContaining({ id: 'by-hand', values: { exposure: 30 } }),
    ]);
  });

  test('turns auto sync on and off; on takes permission to change photos', async () => {
    const window = createMemoryWindow(['a.jpg', 'b.jpg']);
    const proposing = await connect(window);
    const refused = await proposing.call('copy_to_all_photos', {
      photoId: 'a.jpg',
      action: 'auto_sync_on',
    });
    expect(refused.text).toContain('permission');
    expect(window.autoSync_).toBeNull();

    const { call } = await connect(window, 'auto');
    const on = await call('copy_to_all_photos', {
      photoId: 'a.jpg',
      to: ['b.jpg'],
      only: ['tone', 'layers'],
      action: 'auto_sync_on',
    });
    expect(on.data.autoSync).toEqual({
      from: 'a.jpg',
      to: ['b.jpg'],
      only: ['tone'],
    });
    expect(window.autoSync_).toEqual({
      from: 'a.jpg',
      to: ['b.jpg'],
      parts: ['tone'],
    });
    const off = await call('copy_to_all_photos', {
      photoId: null,
      action: 'auto_sync_off',
    });
    expect(off.data.autoSync).toBeNull();
    expect(window.autoSync_).toBeNull();
  });
});

describe('importing photos', () => {
  test('brings photos into Recent with keywords, leaving out a duplicate', async () => {
    const window = createMemoryWindow();
    const { call } = await connect(window);
    const data = btoa('not really a photo');
    const done = await call('import_photos', {
      files: [
        { name: 'IMG_1.jpg', mimeType: 'image/jpeg', data },
        { name: 'rooftop.jpg', mimeType: 'image/jpeg', data },
      ],
      preset: null,
      amount: null,
      addKeywords: ['trip'],
      creator: 'Sangwon',
      copyright: null,
      rating: 3,
      duplicates: null,
    });
    expect(done.data).toEqual({
      imported: [{ workId: expect.any(String), name: 'IMG_1.jpg' }],
      duplicates: ['rooftop.jpg'],
    });
    const listed = await call('list_recent', {
      name: 'IMG_1',
      filter: null,
      collection: null,
      limit: null,
    });
    expect(listed.data).toMatchObject({
      works: [{ name: 'IMG_1.jpg', rating: 3, keywords: ['trip'] }],
    });
    const wrong = await call('import_photos', {
      files: [{ name: 'a.jpg', mimeType: 'image/jpeg', data: 'data:xx' }],
      preset: null,
      amount: null,
      addKeywords: null,
      creator: null,
      copyright: null,
      rating: null,
      duplicates: null,
    });
    expect(wrong.result.isError).toBe(true);
    expect(wrong.text).toMatch(/not base64/);
  });
});
