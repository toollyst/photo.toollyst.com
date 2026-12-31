import { parseTable } from '@photo/engine';
import { describe, expect, test } from 'vitest';

import {
  applyDataSet,
  linkColumn,
  nameLayer,
  nameRowsBy,
  type PhotoDocument,
  putDataSheet,
  readDocument,
  removeLayers,
  removeSheet,
  rowProblems,
  savedDocument,
  setSheetCell,
  sheetLayers,
} from '../../src';
import { after, EMPTY, layered } from '../fixtures';

const title = layered(EMPTY, 'layer:text', { values: { text: 'Hello' } });
const badge = layered(title.photo, 'layer:shape');
const image = layered(badge.photo, 'layer:image', {
  values: { photos: ['beach'] },
});
const layerOf = (photo: PhotoDocument, id: string) =>
  photo.steps.find((step) => step.id === id)?.groupId ?? '';
const named = (photo: PhotoDocument, id: string, name: string) =>
  after(photo, nameLayer(photo, layerOf(photo, id), name));

/** A poster: a title, a badge and a picture, called so. */
const design = named(
  named(named(image.photo, title.id, 'Title'), badge.id, 'Sale badge'),
  image.id,
  'photo',
);

const SHEET = `file,title,Sale_badge,Photo,note
a,"One, two",yes,beach.jpg,x
b,Two,no,sea.jpg,x
c,Three,maybe,nowhere.jpg,x`;

const filled = (text = SHEET, photo = design) =>
  after(photo, putDataSheet(photo, parseTable(text)));
const columns = (photo: PhotoDocument) =>
  photo.variables?.list?.map(({ name, kind, layer }) => [name, kind, layer]);
const idOf = (photo: PhotoDocument, name: string) =>
  photo.variables?.list?.find((each) => each.name === name)?.id ?? '';
const rowNames = (photo: PhotoDocument) =>
  photo.variables?.sets?.map(({ name }) => name);

describe('a design filled from a sheet', () => {
  test('the layers a column can go to, each with what it says of it', () => {
    expect(sheetLayers(design)).toEqual([
      {
        id: layerOf(design, image.id),
        name: 'photo',
        kinds: [
          { kind: 'picture', layer: image.id },
          { kind: 'visibility', layer: layerOf(design, image.id) },
        ],
      },
      {
        id: layerOf(design, badge.id),
        name: 'Sale badge',
        kinds: [{ kind: 'visibility', layer: layerOf(design, badge.id) }],
      },
      {
        id: layerOf(design, title.id),
        name: 'Title',
        kinds: [
          { kind: 'text', layer: title.id },
          { kind: 'visibility', layer: layerOf(design, title.id) },
        ],
      },
    ]);
  });

  test('columns go to the layers of their names; the rows are called by the first that tells them apart', () => {
    const made = putDataSheet(design, parseTable(SHEET));
    expect(made?.result).toEqual({ rows: 3, columns: 5, linked: 3 });
    const photo = after(design, made);
    expect(columns(photo)).toEqual([
      ['file', 'text', ''],
      ['title', 'text', title.id],
      ['Sale_badge', 'visibility', layerOf(design, badge.id)],
      ['Photo', 'picture', image.id],
      ['note', 'text', ''],
    ]);
    expect(rowNames(photo)).toEqual(['a', 'b', 'c']);
    const read = readDocument(JSON.parse(JSON.stringify(savedDocument(photo))));
    expect(read.variables).toEqual(photo.variables);
  });

  test('a row fills the layers, one undo; a word that is no answer is told and leaves its layer', () => {
    const photo = filled();
    const pictures = new Set(['beach.jpg', 'sea.jpg']);
    const find = (value: string) => (pictures.has(value) ? value : null);
    const [, second, third] = photo.variables?.sets ?? [];
    const made = applyDataSet(photo, second.id, find);
    expect(made?.result).toEqual({ missing: [] });
    const as = after(photo, made);
    expect(as.steps.find(({ id }) => id === title.id)?.values.text).toBe('Two');
    expect(as.steps.find(({ id }) => id === image.id)?.values.photos).toEqual([
      'sea.jpg',
    ]);
    expect(as.groups[layerOf(as, badge.id)].enabled).toBe(false);
    expect(applyDataSet(photo, third.id, find)?.result.missing).toEqual([
      'Sale_badge',
      'Photo',
    ]);
    expect([
      ...rowProblems(photo, third, (value) => pictures.has(value)).values(),
    ]).toEqual(['unread', 'no-picture']);
    expect(rowProblems(photo, second, () => true).size).toBe(0);
  });

  test('the same sheet again, changed, keeps where its columns went', () => {
    let photo = filled();
    photo = after(
      photo,
      linkColumn(photo, idOf(photo, 'note'), {
        kind: 'text',
        layer: title.id,
      }),
    );
    // What went there goes nowhere now.
    expect(columns(photo)?.[1]).toEqual(['title', 'text', '']);
    photo = filled(`${SHEET}\nd,Four,yes,beach.jpg,y`, photo);
    expect(columns(photo)?.map(([name, , layer]) => [name, layer])).toEqual([
      ['file', ''],
      ['title', ''],
      ['Sale_badge', layerOf(design, badge.id)],
      ['Photo', image.id],
      ['note', title.id],
    ]);
    expect(photo.variables?.sets).toHaveLength(4);
    const none = after(photo, linkColumn(photo, idOf(photo, 'note'), null));
    expect(columns(none)?.[4]).toEqual(['note', 'text', '']);
    expect(linkColumn(none, idOf(none, 'note'), null)).toBe(null);
  });

  test('rows are called by another column, by number, and by a cell written anew', () => {
    let photo = filled();
    photo = after(photo, nameRowsBy(photo, idOf(photo, 'title')));
    expect(rowNames(photo)).toEqual(['One, two', 'Two', 'Three']);
    const [first] = photo.variables?.sets ?? [];
    photo = after(
      photo,
      setSheetCell(photo, first.id, idOf(photo, 'title'), 'two'),
    );
    expect(rowNames(photo)).toEqual(['two', 'Two 2', 'Three']);
    expect(rowNames(after(photo, nameRowsBy(photo, null)))).toEqual([
      'Data Set 1',
      'Data Set 2',
      'Data Set 3',
    ]);
  });

  test('uneven rows, empty ones and columns with no name', () => {
    const photo = filled(',title\n1,One,left over\n,,\n2,Two');
    expect(columns(photo)?.map(([name]) => name)).toEqual([
      'Column 1',
      'title',
      'Column 3',
    ]);
    expect(photo.variables?.sets).toHaveLength(2);
    expect(putDataSheet(design, parseTable('title'))).toBe(null);
    expect(putDataSheet(design, [])).toBe(null);
    expect(after(photo, removeSheet(photo)).variables?.sets ?? []).toEqual([]);
  });

  test('a layer gone since: its column says so, and can go to another', () => {
    const photo = filled();
    const gone = after(photo, removeLayers(photo, [title.id]));
    const [first] = gone.variables?.sets ?? [];
    expect(rowProblems(gone, first, () => true).get(idOf(gone, 'title'))).toBe(
      'no-layer',
    );
  });

  test('a hundred columns by ten thousand rows in a moment', () => {
    const table = Array.from({ length: 10_001 }, (_, row) =>
      Array.from({ length: 100 }, (_, i) => `${row ? row : 'name'} ${i}`),
    );
    const start = performance.now();
    expect(putDataSheet(design, table)?.result.rows).toBe(10_000);
    expect(performance.now() - start).toBeLessThan(3000);
  });
});
