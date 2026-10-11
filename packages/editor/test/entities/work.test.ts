import { DOCUMENT_VERSION, readDocument } from '@photo/engine-director';
import { describe, expect, it } from 'vitest';

import { workFromHistory } from '../../src/entities/work/lib/from-history';
import { byEdited, readWorkRecord } from '../../src/entities/work/lib/record';
import { thumbSize } from '../../src/entities/work/lib/thumbnail';
import { agoOf, editedText, whenText } from '../../src/entities/work/lib/when';
import {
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
};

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

  it('keep a sample by its id, opened from the sample again', () => {
    const sample = { ...RECORD, source: { kind: 'sample', id: 'beach' } };
    expect(readWorkRecord(sample)?.source).toEqual({
      kind: 'sample',
      id: 'beach',
    });
    expect(
      readWorkRecord({ ...RECORD, source: { kind: 'sample', id: '' } }),
    ).toBeNull();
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

describe('the old photo history, as works', () => {
  const meta = {
    version: 2,
    id: 'photo-1',
    name: 'beach.jpg',
    steps: [
      {
        id: 'step-1',
        toolId: 'adjust-colors',
        values: { light: { brightness: 10 } },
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
        { id: 'a', toolId: 'blur-image', params: { amount: 3 }, enabled: true },
      ],
      output: null,
    });
    expect(work?.document.steps).toEqual([
      { id: 'a', toolId: 'blur-image', values: { amount: 3 }, enabled: true },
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
