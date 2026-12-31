import { describe, expect, it } from 'vitest';

import {
  addCounts,
  addRecords,
  countsMeasured,
  measureLine,
  moveCount,
  type PhotoDocument,
  readDocument,
  recordsCsv,
  removeRecords,
  renameRecord,
  savedDocument,
  setMeasure,
  setMeasureScale,
} from '../../src';
import { after, EMPTY } from '../fixtures';

const FRAME = { width: 1000, height: 500 };
const LINE = { of: 'line', values: { length: 250, angle: 30 } } as const;

const recordsOf = (photo: PhotoDocument) => photo.layout?.records ?? [];

describe('what a length is for real', () => {
  it('says what is measured, from then on', () => {
    const photo = after(
      EMPTY,
      setMeasureScale(EMPTY, { pixels: 125, length: 10, unit: ' µm ' }),
    );
    expect(
      measureLine(photo, { x: 0, y: 0 }, { x: 0.25, y: 0 }, FRAME),
    ).toMatchObject({ length: 20, unit: 'µm' });
    expect(setMeasureScale(photo, { pixels: 0, length: 1, unit: 'm' })).toBe(
      null,
    );
    const back = after(photo, setMeasureScale(photo, null));
    expect(back.layout?.scale).toBeUndefined();
  });

  it('is the document’s unit until it is set', () => {
    const photo = after(EMPTY, setMeasure(EMPTY, { units: 'in', ppi: 100 }));
    expect(
      measureLine(photo, { x: 0, y: 0 }, { x: 0.25, y: 0 }, FRAME),
    ).toMatchObject({ length: 2.5, unit: 'in' });
  });
});

describe('the record', () => {
  it('keeps the numbers as they were said, whatever is set after', () => {
    let photo = after(EMPTY, setMeasure(EMPTY, { units: 'in', ppi: 100 }));
    photo = after(
      photo,
      addRecords(photo, [
        LINE,
        { of: 'area', values: { area: 20000, circularity: 0.8, gray: 120 } },
      ]),
    );
    expect(recordsOf(photo)).toMatchObject([
      { name: 'Line 1', unit: 'in', values: { length: 2.5, angle: 30 } },
      {
        name: 'Selection 1',
        unit: 'in',
        values: { area: 2, circularity: 0.8, gray: 120 },
      },
    ]);
    photo = after(photo, setMeasure(photo, { units: 'px' }));
    photo = after(photo, addRecords(photo, [LINE]));
    expect(recordsOf(photo).map(({ values }) => values.length)).toEqual([
      2.5,
      undefined,
      250,
    ]);
    expect(recordsOf(photo)[2].name).toBe('Line 2');
  });

  it('stays with the work when it is closed and opened', () => {
    let photo = after(EMPTY, addRecords(EMPTY, [LINE]));
    photo = after(
      photo,
      setMeasureScale(photo, { pixels: 3, length: 2, unit: 'km' }),
    );
    const kept = JSON.parse(JSON.stringify(savedDocument(photo)));
    expect(readDocument(kept).layout).toEqual(photo.layout);
  });

  it('has each group of counts by its name', () => {
    let photo = after(
      EMPTY,
      addCounts(EMPTY, [
        { x: 1, y: 1 },
        { x: 2, y: 2 },
      ]),
    );
    const id = photo.layout?.counts?.[0].id ?? '';
    photo = after(photo, moveCount(photo, id, 2, { x: 9, y: 8.004 }));
    expect(photo.layout?.counts?.[0].points).toEqual([
      { x: 1, y: 1 },
      { x: 9, y: 8 },
    ]);
    photo = after(photo, addRecords(photo, countsMeasured(photo)));
    expect(recordsOf(photo)).toMatchObject([
      { name: 'Count Group 1', of: 'count', values: { count: 2 } },
    ]);
  });

  it('is renamed and taken away', () => {
    let photo = after(EMPTY, addRecords(EMPTY, [LINE, LINE]));
    const [first, second] = recordsOf(photo);
    photo = after(photo, renameRecord(photo, first.id, ' Wing '));
    expect(recordsOf(photo)[0].name).toBe('Wing');
    expect(renameRecord(photo, first.id, '  ')).toBe(null);
    photo = after(photo, removeRecords(photo, [second.id]));
    expect(recordsOf(photo)).toHaveLength(1);
    photo = after(photo, removeRecords(photo, null));
    expect(photo.layout?.records).toBeUndefined();
  });

  it('is a table a spreadsheet reads, names that begin like a formula too', () => {
    const photo = after(
      EMPTY,
      addRecords(EMPTY, [
        { ...LINE, name: '날개, 왼쪽 "큰" 것' },
        { ...LINE, name: '=1+1' },
        { of: 'count', name: 'Seeds', values: { count: 12 } },
      ]),
    );
    expect(recordsCsv(recordsOf(photo)).split('\r\n')).toEqual([
      '\uFEFFname,count,length,angle,unit',
      '"날개, 왼쪽 ""큰"" 것",,250,30,px',
      "'=1+1,,250,30,px",
      'Seeds,12,,,px',
      '',
    ]);
  });
});
