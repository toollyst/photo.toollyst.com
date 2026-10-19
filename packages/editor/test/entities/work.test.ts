import { DOCUMENT_VERSION, NO_INFO, readDocument } from '@photo/doc';
import { describe, expect, it } from 'vitest';

import { workAssets, workRefs } from '../../src/entities/work/lib/assets';
import { workFromHistory } from '../../src/entities/work/lib/from-history';
import { byEdited, readWorkRecord } from '../../src/entities/work/lib/record';
import { thumbSize } from '../../src/entities/work/lib/thumbnail';
import { agoOf, editedText, whenText } from '../../src/entities/work/lib/when';
import {
  type AssetLink,
  WORK_VERSION,
  type WorkRecord,
} from '../../src/entities/work/model/types';

const RECORD: WorkRecord = {
  version: WORK_VERSION,
  id: 'work-1',
  name: 'rooftop.jpg',
  createdAt: 100,
  updatedAt: 200,
  width: 4000,
  height: 3000,
  source: {
    kind: 'file',
    ref: 'ref-1',
    name: 'rooftop.jpg',
    type: 'image/jpeg',
    size: 1234,
    modified: 99,
  },
  editedBy: 'Claude',
  thumb: { type: 'image/webp', width: 560, height: 420 },
  assets: ['asset-1'],
  linked: {
    'asset-2': {
      ref: 'ref-2',
      name: 'logo.png',
      type: 'image/png',
      size: 300,
      modified: 98,
      part: { kind: 'whole' },
    },
  },
  edited: true,
  info: {
    ...NO_INFO,
    rating: 4,
    flag: 'pick',
    label: 'green',
    keywords: ['rooftop', 'night'],
    title: 'Over the city',
  },
  file: {
    camera: 'FUJIFILM X-T5',
    iso: 400,
    taken: '2026-09-29T18:35:12',
    gps: { latitude: 37.5, longitude: 127 },
    keywords: ['seoul'],
  },
};

const link = (ref: string, part: AssetLink['part']): AssetLink => ({
  ref,
  name: `${ref}.psd`,
  type: '',
  size: null,
  modified: null,
  part,
});

describe('work records', () => {
  it('read back as written', () => {
    expect(readWorkRecord(JSON.parse(JSON.stringify(RECORD)))).toEqual(RECORD);
  });

  it('keep a canvas made by the app, with no file to find', () => {
    const canvas = { ...RECORD, source: { kind: 'canvas', background: null } };
    expect(readWorkRecord(canvas)?.source).toEqual({
      kind: 'canvas',
      background: null,
    });
  });

  it('read the first version, which kept every asset with the work', () => {
    const { linked: _, edited: __, info: ___, file: ____, ...first } = RECORD;
    expect(readWorkRecord({ ...first, version: 1 })).toEqual({
      ...RECORD,
      linked: {},
      edited: true,
      info: NO_INFO,
      file: null,
    });
  });

  it('read the second, before anything was said about a work', () => {
    const { edited: _, info: __, file: ___, ...second } = RECORD;
    expect(readWorkRecord({ ...second, version: 2 })).toEqual({
      ...RECORD,
      edited: true,
      info: NO_INFO,
      file: null,
    });
    // Never changed after it was made: nothing done to it yet.
    expect(
      readWorkRecord({ ...second, version: 2, updatedAt: 100 })?.edited,
    ).toBe(false);
  });

  it('keep only what a file’s metadata is', () => {
    expect(
      readWorkRecord({
        ...RECORD,
        file: { camera: 'X', iso: '400', gps: { latitude: 1 }, other: 'y' },
      })?.file,
    ).toEqual({ camera: 'X' });
  });

  it('keep the part of its file each linked asset is, and skip damaged links', () => {
    const parts = {
      a: link('ref-a', { kind: 'psd', key: 'layer-3' }),
      b: link('ref-b', { kind: 'svg', index: 2 }),
      c: link('ref-c', { kind: 'project', id: 'inside' }),
      d: { ...link('ref-d', { kind: 'whole' }), ref: '' },
      e: link('ref-e', { kind: 'svg', index: -1 } as never),
      f: { ...link('ref-f', { kind: 'whole' }), part: { kind: 'copy' } },
    };
    expect(
      Object.keys(readWorkRecord({ ...RECORD, linked: parts })?.linked ?? {}),
    ).toEqual(['a', 'b', 'c']);
  });

  it('are skipped when damaged or from a newer version', () => {
    expect(readWorkRecord(null)).toBeNull();
    expect(readWorkRecord({ ...RECORD, version: WORK_VERSION + 1 })).toBeNull();
    expect(readWorkRecord({ ...RECORD, id: 3 })).toBeNull();
    expect(readWorkRecord({ ...RECORD, source: { kind: 'copy' } })).toBeNull();
  });

  it('list newest first', () => {
    const list = [{ updatedAt: 1 }, { updatedAt: 3 }, { updatedAt: 2 }].sort(
      byEdited,
    );
    expect(list.map((each) => each.updatedAt)).toEqual([3, 2, 1]);
  });
});

describe('what a work keeps of its assets', () => {
  const placed = link('ref-logo', { kind: 'whole' });

  it('links what came from a file the device finds again, keeps the rest', () => {
    expect(
      workAssets({
        used: ['logo', 'baked', 'logo'],
        linkOf: (id) => (id === 'logo' ? placed : null),
        has: () => true,
        before: null,
      }),
    ).toEqual({ assets: ['baked'], linked: { logo: placed } });
  });

  it('keeps a link while the asset is used, even when its file was not found', () => {
    const before = { assets: ['old'], linked: { logo: placed } };
    expect(
      workAssets({
        used: ['logo', 'old'],
        linkOf: () => null,
        has: () => false,
        before,
      }),
    ).toEqual({ assets: ['old'], linked: { logo: placed } });
  });

  it('lets go of what the document no longer draws', () => {
    expect(
      workAssets({
        used: [],
        linkOf: () => placed,
        has: () => true,
        before: { assets: ['old'], linked: { logo: placed } },
      }),
    ).toEqual({ assets: [], linked: {} });
  });

  it('stops copying an asset once its file can be found again', () => {
    expect(
      workAssets({
        used: ['logo'],
        linkOf: () => placed,
        has: () => true,
        before: { assets: ['logo'], linked: {} },
      }),
    ).toEqual({ assets: [], linked: { logo: placed } });
  });

  it('names every file a work refers to', () => {
    expect(workRefs(RECORD).sort()).toEqual(['ref-1', 'ref-2']);
    expect(
      workRefs({ ...RECORD, source: { kind: 'canvas', background: null } }),
    ).toEqual(['ref-2']);
  });
});

describe('the old photo history, as works', () => {
  const meta = {
    version: 2,
    id: 'photo-1',
    name: 'beach.jpg',
    steps: [
      {
        id: 'step-1',
        toolId: 'layer:adjust',
        values: { brightness: 10 },
        enabled: true,
      },
    ],
    groups: {},
    selection: { kind: 'step', stepId: 'step-1' },
    createdAt: 10,
    updatedAt: 20,
    source: { type: 'image/jpeg', width: 4000, height: 2000 },
    output: { type: 'image/jpeg', width: 4000, height: 2000 },
    assets: ['asset-1'],
  };

  it('keeps the settings, and refers to the photo instead of a copy', () => {
    const work = workFromHistory(meta);
    expect(work?.record).toMatchObject({
      id: 'photo-1',
      name: 'beach.jpg',
      createdAt: 10,
      updatedAt: 20,
      width: 4000,
      height: 2000,
      editedBy: null,
      assets: ['asset-1'],
      linked: {},
      // Picked again when it opens: the history's copy is not kept.
      source: { kind: 'file', ref: null, name: 'beach.jpg', size: null },
      thumb: { width: 176, height: 88 },
    });
    expect(work?.thumbFile).toBe('output-thumb');
    expect(work?.document.version).toBe(DOCUMENT_VERSION);
    expect(readDocument(work?.document).steps).toEqual(meta.steps);
    expect(readDocument(work?.document).selection).toEqual(meta.selection);
  });

  it('reads the first version, whose steps called their values params', () => {
    const work = workFromHistory({
      ...meta,
      version: 1,
      steps: [
        { id: 'a', toolId: 'layer:blur', params: { amount: 3 }, enabled: true },
      ],
      output: null,
    });
    expect(work?.document.steps).toEqual([
      { id: 'a', toolId: 'layer:blur', values: { amount: 3 }, enabled: true },
    ]);
    expect(work?.thumbFile).toBe('source-thumb');
  });

  it('skips what it can’t read', () => {
    expect(workFromHistory(null)).toBeNull();
    expect(workFromHistory({ ...meta, version: 3 })).toBeNull();
    expect(workFromHistory({ ...meta, source: null })).toBeNull();
    expect(workFromHistory({ ...meta, steps: [{ id: 1 }] })).toBeNull();
  });
});

describe('when a work was edited', () => {
  const at = new Date(2026, 9, 8, 15, 0).getTime();
  const later = (minutes: number) => at + minutes * 60_000;
  const daysLater = (days: number) => new Date(2026, 9, 8 + days, 9).getTime();

  it('is said as people say it', () => {
    expect(agoOf(at, later(0.5))).toEqual({ kind: 'now' });
    expect(agoOf(at, later(5))).toEqual({ kind: 'minutes', count: 5 });
    expect(agoOf(at, later(120))).toEqual({ kind: 'today' });
    expect(agoOf(at, daysLater(1))).toEqual({ kind: 'yesterday' });
    expect(agoOf(at, daysLater(3))).toEqual({ kind: 'days', count: 3 });
    expect(agoOf(at, daysLater(9))).toEqual({ kind: 'last-week' });
    expect(agoOf(at, daysLater(16))).toEqual({ kind: 'weeks', count: 2 });
    expect(agoOf(at, daysLater(40))).toEqual({ kind: 'last-month' });
    expect(agoOf(at, daysLater(70))).toEqual({ kind: 'months', count: 2 });
  });

  it('reads in Recent and in the top bar', () => {
    expect(whenText(at, undefined, later(5))).toBe('Today');
    expect(whenText(at, undefined, daysLater(3))).toBe('3 days ago');
    expect(editedText(at, undefined, later(0))).toBe('Edited just now');
    expect(editedText(at, undefined, later(5))).toBe('Edited 5 min ago');
    expect(editedText(at, undefined, daysLater(1))).toBe('Edited yesterday');
  });
});

describe('thumbnails', () => {
  it('fit Recent’s card at twice its pixels, never larger than the photo', () => {
    expect(thumbSize(4000, 3000)).toEqual({ width: 560, height: 420 });
    expect(thumbSize(1080, 1920)).toEqual({ width: 560, height: 996 });
    expect(thumbSize(300, 9000)).toEqual({ width: 37, height: 1120 });
    expect(thumbSize(200, 100)).toEqual({ width: 200, height: 100 });
  });
});
