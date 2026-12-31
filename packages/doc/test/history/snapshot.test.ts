import { describe, expect, it } from 'vitest';

import {
  keepOpened,
  mapSnapshotSteps,
  namedSnapshots,
  nextSnapshotName,
  openedAlone,
  openedLayers,
  type PhotoDocument,
  photosRead,
  pictureSnapshot,
  putBackSnapshot,
  readSnapshots,
  removeSnapshot,
  renameSnapshot,
  restoreSnapshot,
  retargetPhotos,
  retargetStep,
  type Snapshot,
  type Step,
  savedSnapshots,
  snapshotAssets,
  snapshotLayerCounts,
  snapshotLayers,
  snapshotNow,
  snapshotSteps,
  takeSnapshot,
} from '../../src';
import { add, after, EMPTY } from '../fixtures';

/** A photo developed as Lightroom would: white balance and tone in Adjust, a LUT, a crop, text. */
function developed(): PhotoDocument {
  let photo = add(EMPTY, 'layer:adjust', {
    values: { temperature: 30, exposure: 20, saturation: 10 },
  });
  photo = add(photo, 'layer:tone', { values: { highlights: -40 } });
  photo = add(photo, 'layer:vignette');
  photo = add(photo, 'layer:crop');
  return add(photo, 'layer:text', { values: { text: 'Hello' } });
}

/** A step of a shape, as a design of many layers has them. */
const shape = (id: string, n: number, groupId?: string): Step => ({
  id,
  toolId: 'layer:shape',
  enabled: true,
  ...(groupId ? { groupId } : {}),
  values: {
    shape: n % 2 ? 'rect' : 'ellipse',
    fill: '#336699',
    stroke: '#000000',
    strokeWidth: 2,
    opacity: 100,
    placement: {
      x: (n % 17) / 20,
      y: (n % 13) / 20,
      width: 0.1,
      height: 0.1,
      rotation: 0,
    },
  },
});

/** A design of `count` layers, a few of them in layers (groups). */
function design(count: number): PhotoDocument {
  const groups: PhotoDocument['groups'] = {};
  const steps: Step[] = [];
  for (let n = 0; n < count; n++) {
    const groupId = n % 10 < 3 ? `g${Math.floor(n / 10)}` : undefined;
    if (groupId && !groups[groupId]) {
      groups[groupId] = { id: groupId, name: `Layer ${n}`, enabled: true };
    }
    steps.push(shape(`s${n}`, n, groupId));
  }
  return { steps, groups, selection: { kind: 'output' } };
}

/** The same step with one value set: edits never change what they are given. */
const withValue = (step: Step, key: string, value: unknown): Step => ({
  ...step,
  values: { ...step.values, [key]: value },
});

const layersOf = ({ steps, groups }: PhotoDocument) => ({ steps, groups });

/** A seeded random number in 0–1, the same every run. */
function random(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
    return state / 2_147_483_648;
  };
}

describe('snapshots', () => {
  it('keep the layers as they were, and going back is one edit', () => {
    const before = developed();
    const list = takeSnapshot([], before, ' Before  crop ', 5, 's1');
    expect(list).toEqual([
      expect.objectContaining({ id: 's1', name: 'Before crop', at: 5 }),
    ]);
    const changed = add(before, 'layer:grain');
    const edit = restoreSnapshot(changed, list, 's1');
    expect(edit?.label).toBe('Go back to Before crop');
    const back = after(changed, edit);
    expect(back.steps).toEqual(before.steps);
    expect(back.groups).toEqual(before.groups);
    expect(restoreSnapshot(back, list, 's1')).toBeNull();
    expect(restoreSnapshot(back, list, 'nope')).toBeNull();
  });

  it('know the one the photo is as now, the newest of those alike', () => {
    const one = developed();
    const two = add(one, 'layer:grain');
    let list = keepOpened(one, 1);
    expect(snapshotNow(one, list)).toBeNull();
    list = takeSnapshot(list, one, 'One', 2, 'a');
    list = takeSnapshot(list, two, 'Two', 3, 'b');
    list = takeSnapshot(list, one, 'One again', 4, 'c');
    expect(snapshotNow(structuredClone(one), list)).toBe('c');
    expect(snapshotNow(two, list)).toBe('b');
    const last = one.steps.length - 1;
    const other = {
      ...one,
      steps: one.steps.with(last, withValue(one.steps[last], 'text', 'Bye')),
    };
    expect(snapshotNow(other, list)).toBeNull();
    // The same steps in another order.
    expect(
      snapshotNow({ ...one, steps: one.steps.toReversed() }, list),
    ).toBeNull();
  });

  it('are named, renamed and removed', () => {
    const one = takeSnapshot([], EMPTY, nextSnapshotName([]), 1, 'a');
    expect(one[0].name).toBe('Snapshot 1');
    const list = takeSnapshot(one, EMPTY, 'Snapshot 2', 2, 'b');
    expect(nextSnapshotName(list)).toBe('Snapshot 3');
    expect(renameSnapshot(list, 'b', 'Warm')?.[1].name).toBe('Warm');
    expect(removeSnapshot(list, 'a')?.map((each) => each.id)).toEqual(['b']);
    expect(removeSnapshot(list, 'nope')).toBeNull();
  });

  it('read back as kept, with their documents’ version', () => {
    const photo = developed();
    let list = takeSnapshot([], photo, 'One', 1, 'a');
    list = takeSnapshot(list, add(photo, 'layer:grain'), 'Two', 2, 'b');
    const kept = JSON.parse(JSON.stringify(savedSnapshots(list)));
    expect(kept.at(-1).layers.version).toBeGreaterThan(0);
    const read = readSnapshots(kept);
    expect(read.map((each) => [each.id, each.name, each.at])).toEqual([
      ['a', 'One', 1],
      ['b', 'Two', 2],
    ]);
    expect(snapshotLayers(read, 'a')).toEqual(layersOf(photo));
    expect(snapshotLayers(read, 'b')).toEqual(snapshotLayers(list, 'b'));
    expect(
      readSnapshots([
        { ...kept[1], layers: { ...kept[1].layers, steps: 'no' } },
      ]),
    ).toEqual([]);
    // A snapshot kept whole, as before they kept only what differs: gone.
    expect(
      readSnapshots([{ id: 'x', name: 'x', at: 1, document: kept[1].layers }]),
    ).toEqual([]);
    // One whose change is damaged takes the older ones with it.
    expect(
      readSnapshots([kept[0], { ...kept[0], change: 7 }, kept[1]]).map(
        (each) => each.id,
      ),
    ).toEqual(['b']);
    // A change that makes a step a document would refuse, or leaves the
    // layers out of order, is damaged too: never restored (RT-142).
    const id = kept[1].layers.steps[0].id;
    for (const change of [
      { edits: { [id]: { set: { toolId: 7, enabled: 'x' } } } },
      { edits: { [id]: { unset: ['toolId', 'enabled'] } } },
      { after: { [id]: id } },
    ]) {
      expect(
        readSnapshots([{ ...kept[0], change }, kept[1]]).map((each) => each.id),
      ).toEqual(['b']);
    }
    // Another version of the app wrote them: they throw, as its document would.
    expect(() =>
      readSnapshots([
        { ...kept[1], layers: { ...kept[1].layers, version: 999 } },
      ]),
    ).toThrow(/newer version/);
    expect(() =>
      readSnapshots([
        kept[0],
        { ...kept[1], layers: { ...kept[1].layers, version: 1 } },
      ]),
    ).toThrow(/earlier version/);
  });

  it('name the photos their layers read, and point at them anew, each kept as what differs', () => {
    const image = (photos: string[], opacity = 100): Step => ({
      id: 'img',
      toolId: 'layer:image',
      enabled: true,
      values: { photos, opacity },
    });
    const at = (steps: Step[]): PhotoDocument => ({ ...EMPTY, steps });
    const documents = [
      at([image(['old'])]),
      at([image(['old'], 50)]),
      at([image(['kept'], 50), shape('s', 1)]),
      at([image(['old', 'kept'], 20)]),
    ];
    let list: Snapshot[] = [];
    for (const [n, document] of documents.entries()) {
      list = takeSnapshot(list, document, `n${n}`, n, `n${n}`);
    }
    expect(photosRead(snapshotSteps(list)).sort()).toEqual(['kept', 'old']);
    const moved = mapSnapshotSteps(list, (step) =>
      retargetStep(step, { old: 'new' }),
    );
    for (const [n, document] of documents.entries()) {
      expect(snapshotLayers(moved, `n${n}`)).toEqual(
        layersOf(retargetPhotos(document, { old: 'new' })),
      );
    }
    expect(photosRead(snapshotSteps(moved)).sort()).toEqual(['kept', 'new']);
  });

  it('name the assets their layers draw', () => {
    const photo = add(EMPTY, 'layer:bitmap', { values: { asset: 'px-1' } });
    let list = takeSnapshot([], photo, 'a', 1);
    expect(snapshotAssets(list)).toEqual(['px-1']);
    const other = photo.steps.map((step) =>
      step.toolId === 'layer:bitmap' ? withValue(step, 'asset', 'px-2') : step,
    );
    list = takeSnapshot(list, { ...photo, steps: other }, 'b', 2);
    expect(snapshotAssets(list).sort()).toEqual(['px-1', 'px-2']);
    // The newest gone, only the older one's pixels are needed.
    expect(snapshotAssets(removeSnapshot(list, list[1].id) ?? [])).toEqual([
      'px-1',
    ]);
  });

  it('go back exactly, whatever was added, removed, moved or regrouped between, and whichever are removed', () => {
    const next = random(7);
    let photo = design(40);
    let made = 0;
    const documents: PhotoDocument[] = [];
    let list: Snapshot[] = [];
    for (let n = 0; n < 300; n++) {
      const steps = [...photo.steps];
      let groups = photo.groups;
      const pick = () => Math.floor(next() * steps.length);
      const roll = next();
      if (roll < 0.2 || steps.length < 5) {
        steps.splice(pick(), 0, shape(`new${made++}`, n));
      } else if (roll < 0.35) {
        steps.splice(pick(), 1);
      } else if (roll < 0.5) {
        const [moved] = steps.splice(pick(), 1);
        steps.splice(pick(), 0, moved);
      } else if (roll < 0.6) {
        const at = pick();
        const { groupId: _, ...out } = steps[at];
        steps[at] = next() < 0.5 ? out : { ...steps[at], groupId: 'g0' };
      } else if (roll < 0.7) {
        const id = `g${Math.floor(next() * 6)}`;
        groups = groups[id]
          ? next() < 0.5
            ? Object.fromEntries(
                Object.entries(groups).filter(([key]) => key !== id),
              )
            : { ...groups, [id]: { ...groups[id], name: `Renamed ${n}` } }
          : { ...groups, [id]: { id, name: `Layer ${n}`, enabled: true } };
      } else if (roll < 0.8) {
        const at = pick();
        const { locked: _, ...unlocked } = steps[at];
        steps[at] = steps[at].locked
          ? unlocked
          : { ...steps[at], locked: true };
      } else {
        const at = pick();
        steps[at] =
          next() < 0.3
            ? { ...steps[at], values: { fill: '#ffffff' } }
            : withValue(steps[at], 'opacity', Math.round(next() * 100));
      }
      photo = { ...photo, steps, groups };
      // Some taken twice over the same layers.
      const times = next() < 0.1 ? 2 : 1;
      for (let t = 0; t < times; t++) {
        list = takeSnapshot(list, photo, `n${documents.length}`, n);
        documents.push(photo);
      }
    }
    const check = () => {
      for (const snapshot of list) {
        const index = Number(snapshot.name.slice(1));
        expect(snapshotLayers(list, snapshot.id)).toEqual(
          layersOf(documents[index]),
        );
      }
      expect(snapshotLayerCounts(list)).toEqual(
        list.map(
          (snapshot) => documents[Number(snapshot.name.slice(1))].steps.length,
        ),
      );
    };
    check();
    // Kept and read back, they still go back exactly.
    list = readSnapshots(JSON.parse(JSON.stringify(savedSnapshots(list))));
    check();
    // Removed here and there, in runs, the newest and the oldest.
    while (list.length > 3) {
      const at =
        next() < 0.15
          ? list.length - 1
          : next() < 0.15
            ? 0
            : Math.floor(next() * list.length);
      list = removeSnapshot(list, list[at].id) ?? list;
      if (list.length % 25 === 0) check();
    }
    check();
  }, 60_000);
});

describe('snapshots by the thousand', () => {
  const LAYERS = 300;
  const COUNT = 5_000;

  /**
   * What copying the document once takes here and now (the median of a
   * few), as the old snapshots did each time: the times below are counted
   * in it, so a loaded machine slows both alike.
   */
  const copyTime = (document: PhotoDocument) => {
    const times = Array.from({ length: 15 }, () => {
      const started = performance.now();
      structuredClone(document);
      return performance.now() - started;
    }).sort((a, b) => a - b);
    return times[7];
  };

  it('keep only what changed, and are taken, restored and removed quickly', () => {
    const first = design(LAYERS);
    const copy = copyTime(first);
    let taken = 0;
    const documents: PhotoDocument[] = [];
    let photo = first;
    let list: Snapshot[] = [];
    for (let n = 0; n < COUNT; n++) {
      // One value of one layer changes between snapshots, as a person
      // nudges, recolors and fades.
      const at = (n * 37) % LAYERS;
      const steps = [...photo.steps];
      steps[at] =
        n % 3
          ? withValue(steps[at], 'opacity', n % 100)
          : withValue(
              steps[at],
              'fill',
              `#${(n % 0xffffff).toString(16).padStart(6, '0')}`,
            );
      photo = { ...photo, steps };
      const started = performance.now();
      list = takeSnapshot(list, photo, `Snapshot ${n + 1}`, n, `snap-${n}`);
      taken += performance.now() - started;
      documents.push(photo);
    }
    expect(list).toHaveLength(COUNT);

    // Kept, they grow with what changed, not with the document each time.
    const whole = JSON.stringify(
      savedSnapshots(takeSnapshot([], first, 'x', 0)),
    ).length;
    const kept = JSON.stringify(savedSnapshots(list)).length;
    const perSnapshot = (kept - whole) / COUNT;
    expect(perSnapshot).toBeLessThan(300);
    expect(kept).toBeLessThan((whole * COUNT) / 100);

    // Going back to any of them is exact: the newest, the oldest, between.
    const now = { ...photo, steps: photo.steps.slice(1) };
    for (const n of [COUNT - 1, 0, 1, 2_500, 4_321, COUNT - 2]) {
      const back = after(now, restoreSnapshot(now, list, `snap-${n}`));
      expect(back.steps).toEqual(documents[n].steps);
      expect(back.groups).toEqual(documents[n].groups);
    }
    // The oldest is the furthest back: the median of a few.
    const restored = Array.from({ length: 5 }, () => {
      const started = performance.now();
      restoreSnapshot(now, list, 'snap-0');
      return performance.now() - started;
    }).sort((a, b) => a - b)[2];

    // Removing a thousand here and there, the oldest first, keeps the rest exact.
    const removeStarted = performance.now();
    const next = random(11);
    for (let i = 0; i < 1_000; i++) {
      const at = i % 4 === 0 ? 0 : Math.floor(next() * list.length);
      list = removeSnapshot(list, list[at].id) ?? list;
    }
    const removed = performance.now() - removeStarted;
    expect(list).toHaveLength(COUNT - 1_000);
    for (const snapshot of list.filter((_, i) => i % 400 === 0)) {
      const n = Number(snapshot.id.slice(5));
      expect(snapshotLayers(list, snapshot.id)?.steps).toEqual(
        documents[n].steps,
      );
    }
    expect(snapshotLayerCounts(list).every((count) => count === LAYERS)).toBe(
      true,
    );

    // Generous, but real, in copies of the document: a take looks over the
    // document once (the old ones copied it whole), going back to any one
    // reads each change back to it once, and a removal joins two changes
    // (walking the thousands back for each would take thousands of copies).
    const unit = Math.max(copy, copyTime(first));
    expect(taken / COUNT).toBeLessThan(unit * 25);
    expect(restored).toBeLessThan(unit * 60);
    expect(removed).toBeLessThan(unit * 2_000);
  }, 300_000);
});

describe('what a file came with', () => {
  const file = add(EMPTY, 'layer:shape', { values: { fill: '#ff0000' } });

  it('is kept as the first, apart from those taken by name', () => {
    expect(keepOpened(EMPTY, 1)).toEqual([]);
    const opened = keepOpened(file, 1);
    expect(namedSnapshots(opened)).toEqual([]);
    expect(nextSnapshotName(opened)).toBe('Snapshot 1');
    let list = takeSnapshot(opened, add(file, 'layer:grain'), 'One', 2, 'a');
    list = takeSnapshot(list, EMPTY, 'Two', 3, 'b');
    expect(namedSnapshots(list).map(({ id }) => id)).toEqual(['a', 'b']);
    expect(openedLayers(list)).toEqual({
      steps: file.steps,
      groups: file.groups,
    });
    expect(openedLayers(takeSnapshot([], file, 'One', 2))).toBeNull();
  });

  it('is never renamed or taken away, and is read back as what it is', () => {
    const [opened] = keepOpened(file, 1);
    const list = takeSnapshot([opened], EMPTY, 'One', 2, 'a');
    expect(removeSnapshot(list, opened.id)).toBeNull();
    expect(renameSnapshot(list, opened.id, 'Mine')).toBeNull();
    const without = removeSnapshot(list, 'a');
    expect(without).toEqual([opened]);
    const read = readSnapshots(
      JSON.parse(JSON.stringify(savedSnapshots(list))),
    );
    expect(read).toEqual(list);
    expect(openedLayers(read)?.steps).toEqual(file.steps);
  });

  it('is what another photo on the same file takes with it, alone', () => {
    const [opened] = keepOpened(file, 1);
    const list = takeSnapshot([opened], EMPTY, 'One', 2, 'a');
    expect(openedAlone(list)).toEqual([opened]);
    expect(openedAlone(takeSnapshot([], file, 'One', 2))).toEqual([]);
  });
});

describe('a snapshot’s small picture', () => {
  it('goes with it, and only a picture is read', () => {
    const list = pictureSnapshot(
      takeSnapshot([], EMPTY, 'One', 1, 'a'),
      'a',
      'data:image/webp;base64,AAAA',
    );
    const saved = JSON.parse(JSON.stringify(savedSnapshots(list)));
    expect(readSnapshots(saved)[0].picture).toBe('data:image/webp;base64,AAAA');
    saved[0].picture = 'https://example.com/a.png';
    expect(readSnapshots(saved)[0].picture).toBeUndefined();
  });
});

describe('one put back', () => {
  it('is where and what it was, whatever was taken or removed since', () => {
    const documents = ['a', 'b', 'c', 'd'].map((id, n) =>
      add(EMPTY, n % 2 ? 'layer:grain' : 'layer:shape', { name: id }),
    );
    let list: Snapshot[] = [];
    documents.forEach((document, n) => {
      const id = 'abcd'[n];
      list = takeSnapshot(list, document, id, n, id);
    });
    const layersIn = (of: readonly Snapshot[]) =>
      of.map(({ id }) => [id, snapshotLayers(of, id)]);
    for (const { id } of list) {
      const without = removeSnapshot(list, id) ?? [];
      const back = putBackSnapshot(without, list, id) ?? [];
      expect(layersIn(back)).toEqual(layersIn(list));
      // Another gone and another taken meanwhile.
      const other = id === 'c' ? 'd' : 'c';
      const later = takeSnapshot(
        removeSnapshot(without, other) ?? [],
        EMPTY,
        'e',
        9,
        'e',
      );
      const put = putBackSnapshot(later, list, id) ?? [];
      expect(put.map((each) => each.id)).toEqual(
        [...'abcd', 'e'].filter((each) => each !== other),
      );
      expect(snapshotLayers(put, id)).toEqual(snapshotLayers(list, id));
      expect(snapshotLayers(put, 'e')).toEqual({ steps: [], groups: {} });
    }
    expect(putBackSnapshot(list, list, 'a')).toBeNull();
  });
});
