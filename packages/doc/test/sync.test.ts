import { describe, expect, it } from 'vitest';

import {
  nextSnapshotName,
  type PhotoDocument,
  readSnapshots,
  removeSnapshot,
  renameSnapshot,
  restoreSnapshot,
  savedSnapshots,
  snapshotAssets,
  syncPartsOf,
  syncSettings,
  takeSnapshot,
  withSnapshot,
} from '../src';
import { add, after, EMPTY, tools } from './fixtures';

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

const own = (photo: PhotoDocument, toolId: string) =>
  photo.steps.find((step) => step.toolId === toolId && !step.groupId);

/** A local adjustment's mask: the sky, found on each photo. */
const SKY = {
  mask: 'area',
  maskSelection: {
    parts: [{ op: 'add', shape: { kind: 'sky' } }],
    feather: 0,
    invert: false,
  },
};

describe('syncing chosen settings', () => {
  it('knows the parts a photo has settings in', () => {
    expect(syncPartsOf(developed())).toEqual([
      'white-balance',
      'tone',
      'presence',
      'effects',
      'crop',
      'layers',
    ]);
  });

  it('copies white balance only: Adjust’s temperature and tint, nothing else', () => {
    const source = developed();
    const target = add(EMPTY, 'layer:adjust', {
      values: { temperature: -10, exposure: -50 },
    });
    const synced = after(
      target,
      syncSettings(target, source, ['white-balance'], 'beach.jpg'),
    );
    expect(tools(synced)).toEqual(['layer:adjust']);
    expect(own(synced, 'layer:adjust')?.values).toMatchObject({
      temperature: 30,
      tint: 0,
      exposure: -50,
    });
    // The same step: nothing else of the photo moves.
    expect(own(synced, 'layer:adjust')?.id).toBe(target.steps[0].id);
  });

  it('adds what the target lacks under its layers, and resets what the source lacks', () => {
    const source = developed();
    let target = add(EMPTY, 'layer:levels');
    target = add(target, 'layer:shape');
    const edit = syncSettings(target, source, ['tone'], 'beach.jpg');
    expect(edit?.label).toBe('Sync settings from beach.jpg');
    const synced = after(target, edit);
    // Levels went (the source has none), Adjust and Tone came in the
    // source's order, the shape stays on top.
    expect(tools(synced)).toEqual([
      'layer:adjust',
      'layer:tone',
      'layer:board',
      'layer:shape',
    ]);
    expect(own(synced, 'layer:tone')?.values.highlights).toBe(-40);
    expect(own(synced, 'layer:adjust')?.values).toMatchObject({
      exposure: 20,
      temperature: 0,
      saturation: 0,
    });
    // New ids: the source's steps stay its own.
    expect(own(synced, 'layer:tone')?.id).not.toBe(
      own(source, 'layer:tone')?.id,
    );
  });

  it('puts what it adds in the source’s order, round what the target has', () => {
    let source = add(EMPTY, 'layer:adjust', { values: { contrast: -10 } });
    source = add(source, 'layer:tone', { values: { shadows: 20 } });
    source = add(source, 'layer:mixer', { values: { greenSaturation: -30 } });
    source = add(source, 'layer:vignette');
    source = add(source, 'layer:grain');
    const parts = ['tone', 'color', 'effects'] as const;
    // Onto nothing: as the source has them, Adjust first (Lightroom's Basic
    // under everything), not after the grain.
    const fresh = after(EMPTY, syncSettings(EMPTY, source, parts, 'a'));
    expect(tools(fresh)).toEqual([
      'layer:adjust',
      'layer:tone',
      'layer:mixer',
      'layer:vignette',
      'layer:grain',
    ]);
    // Onto a photo with its own vignette and a shape on a layer: the vignette
    // replaced where it is, the rest round it as in the source, the shape on top.
    let target = add(EMPTY, 'layer:vignette', { values: { amount: 80 } });
    target = add(target, 'layer:shape');
    const synced = after(target, syncSettings(target, source, parts, 'a'));
    expect(tools(synced)).toEqual([
      'layer:adjust',
      'layer:tone',
      'layer:mixer',
      'layer:vignette',
      'layer:grain',
      'layer:board',
      'layer:shape',
    ]);
    expect(own(synced, 'layer:vignette')?.id).toBe(target.steps[0].id);
  });

  it('never the crop unless asked', () => {
    const source = developed();
    const synced = after(
      EMPTY,
      syncSettings(EMPTY, source, ['tone', 'presence', 'effects'], 'a'),
    );
    expect(tools(synced)).not.toContain('layer:crop');
    expect(tools(synced)).toContain('layer:vignette');
    const cropped = after(EMPTY, syncSettings(EMPTY, source, ['crop'], 'a'));
    expect(tools(cropped)).toEqual(['layer:crop']);
  });

  it('copies layers in place of the target’s, its own settings kept', () => {
    const source = developed();
    let target = add(EMPTY, 'layer:tone', { values: { shadows: 50 } });
    target = add(target, 'layer:shape');
    const synced = after(target, syncSettings(target, source, ['layers'], 'a'));
    expect(tools(synced)).toEqual(['layer:tone', 'layer:board', 'layer:text']);
    expect(own(synced, 'layer:tone')?.values.shadows).toBe(50);
    const board = synced.steps.find((step) => step.toolId === 'layer:board');
    expect(board?.groupId).toBeTruthy();
    expect(board?.groupId).not.toBe(
      source.steps.find((step) => step.toolId === 'layer:board')?.groupId,
    );
  });

  it('has nothing to do when the settings are the same already, or none are chosen', () => {
    const source = developed();
    const once = after(EMPTY, syncSettings(EMPTY, source, ['tone'], 'a'));
    expect(syncSettings(once, source, ['tone'], 'a')).toBeNull();
    expect(syncSettings(once, source, [], 'a')).toBeNull();
  });

  it('copies local adjustments as Masking: a masked Adjust whole, apart from the photo’s', () => {
    let source = add(EMPTY, 'layer:adjust', { values: { exposure: 20 } });
    source = add(source, 'layer:adjust', {
      values: { exposure: 50, ...SKY },
    });
    expect(syncPartsOf(source)).toEqual(['tone', 'masks']);
    const target = add(EMPTY, 'layer:adjust', { values: { exposure: -10 } });
    // Tone alone leaves the sky out, and the photo’s Adjust takes it.
    const toned = after(target, syncSettings(target, source, ['tone'], 'a'));
    expect(toned.steps.map((step) => step.values.exposure)).toEqual([20]);
    const masked = after(target, syncSettings(target, source, ['masks'], 'a'));
    expect(
      masked.steps.map((step) => [step.values.exposure, step.values.mask]),
    ).toEqual([
      [-10, 'none'],
      [50, 'area'],
    ]);
    // Again, it replaces the local one, not the photo’s.
    const brighter = {
      ...source,
      steps: source.steps.map((step, index) =>
        index === 1
          ? { ...step, values: { ...step.values, exposure: 80 } }
          : step,
      ),
    };
    const again = after(masked, syncSettings(masked, brighter, ['masks'], 'a'));
    expect(again.steps.map((step) => step.values.exposure)).toEqual([-10, 80]);
    // A mask of this photo’s pixels is its own: never copied.
    const held = add(EMPTY, 'layer:hue', {
      values: { mask: 'pixels', maskImage: 'asset-1' },
    });
    expect(syncPartsOf(held)).toEqual([]);
  });

  it('never copies a face’s points: they are where this photo’s face is', () => {
    const source = add(EMPTY, 'layer:face');
    expect(syncPartsOf(source)).toEqual([]);
    expect(syncSettings(EMPTY, source, ['effects', 'retouch'], 'a')).toBeNull();
  });
});

describe('snapshots', () => {
  it('keep the layers as they were, and going back is one edit', () => {
    const before = developed();
    const snapshot = takeSnapshot(before, ' Before  crop ', 5, 's1');
    expect(snapshot).toMatchObject({ id: 's1', name: 'Before crop', at: 5 });
    const changed = add(before, 'layer:grain');
    const edit = restoreSnapshot(changed, snapshot);
    expect(edit?.label).toBe('Go back to Before crop');
    const back = after(changed, edit);
    expect(back.steps).toEqual(before.steps);
    expect(back.groups).toEqual(before.groups);
    expect(restoreSnapshot(back, snapshot)).toBeNull();
  });

  it('are named, renamed and removed', () => {
    const one = takeSnapshot(EMPTY, nextSnapshotName([]), 1, 'a');
    expect(one.name).toBe('Snapshot 1');
    const list = withSnapshot([one], takeSnapshot(EMPTY, 'Snapshot 2', 2, 'b'));
    expect(nextSnapshotName(list)).toBe('Snapshot 3');
    expect(renameSnapshot(list, 'b', 'Warm')?.[1].name).toBe('Warm');
    expect(removeSnapshot(list, 'a')?.map((each) => each.id)).toEqual(['b']);
    expect(removeSnapshot(list, 'nope')).toBeNull();
  });

  it('read back as kept, with their documents’ versions', () => {
    const list = [takeSnapshot(developed(), 'One', 1, 'a')];
    const kept = JSON.parse(JSON.stringify(savedSnapshots(list)));
    expect(kept[0].document.version).toBeGreaterThan(0);
    expect(readSnapshots(kept)).toEqual(list);
    expect(
      readSnapshots([
        { id: 'x', document: { ...kept[0].document, steps: 'no' } },
      ]),
    ).toEqual([]);
    expect(() =>
      readSnapshots([
        { id: 'x', document: { ...kept[0].document, version: 1 } },
      ]),
    ).toThrow(/earlier version/);
    expect(() =>
      readSnapshots([
        { id: 'x', document: { ...kept[0].document, version: 999 } },
      ]),
    ).toThrow(/newer version/);
  });

  it('name the assets their layers draw', () => {
    const photo = add(EMPTY, 'layer:bitmap', { values: { asset: 'px-1' } });
    expect(snapshotAssets([takeSnapshot(photo, 'a', 1)])).toEqual(['px-1']);
  });
});
