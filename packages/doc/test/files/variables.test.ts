import { describe, expect, test } from 'vitest';

import {
  addDataSet,
  applyDataSet,
  changeDataSet,
  defineVariable,
  importDataSets,
  type PhotoDocument,
  readDocument,
  removeDataSet,
  removeVariable,
  renameVariable,
  savedDocument,
} from '../../src';
import { after, EMPTY, layered } from '../fixtures';

const text = layered(EMPTY, 'layer:text', { values: { text: 'Hello' } });
const shape = layered(text.photo, 'layer:shape');
const image = layered(shape.photo, 'layer:image', {
  values: { photos: ['beach'] },
});
const design = image.photo;
const groupOf = (photo: PhotoDocument, id: string) =>
  photo.steps.find((step) => step.id === id)?.groupId ?? '';

/** The design with a text, a visibility (the shape's layer) and a picture variable. */
function withVariables() {
  let photo = design;
  const name = defineVariable(photo, { layer: text.id, kind: 'text' });
  photo = after(photo, name);
  const shown = defineVariable(photo, {
    layer: groupOf(photo, shape.id),
    kind: 'visibility',
    name: 'badge',
  });
  photo = after(photo, shown);
  const picture = defineVariable(photo, {
    layer: image.id,
    kind: 'picture',
    name: 'photo',
  });
  photo = after(photo, picture);
  return { photo, ids: [name?.result, shown?.result, picture?.result] };
}

const stepOf = (photo: PhotoDocument, id: string) =>
  photo.steps.find((step) => step.id === id);

describe('variables', () => {
  test('a layer carries the kinds it can, one of each', () => {
    expect(defineVariable(design, { layer: text.id, kind: 'text' })).not.toBe(
      null,
    );
    expect(defineVariable(design, { layer: shape.id, kind: 'text' })).toBe(
      null,
    );
    expect(
      defineVariable(design, { layer: image.id, kind: 'picture' }),
    ).not.toBe(null);
    expect(defineVariable(design, { layer: text.id, kind: 'picture' })).toBe(
      null,
    );
    expect(
      defineVariable(design, { layer: 'nowhere', kind: 'visibility' }),
    ).toBe(null);
    const { photo } = withVariables();
    expect(photo.variables?.list?.map((each) => each.name)).toEqual([
      'variable1',
      'badge',
      'photo',
    ]);
    expect(defineVariable(photo, { layer: text.id, kind: 'text' })).toBe(null);
  });

  test('names stay apart; a removed variable leaves the sets', () => {
    const { photo, ids } = withVariables();
    const renamed = after(photo, renameVariable(photo, 'variable1', 'Badge'));
    expect(renamed.variables?.list?.[0].name).toBe('Badge 2');
    const withSet = after(photo, addDataSet(photo));
    const gone = after(withSet, removeVariable(withSet, 'badge'));
    expect(gone.variables?.list).toHaveLength(2);
    expect(Object.keys(gone.variables?.sets?.[0].values ?? {})).not.toContain(
      ids[1],
    );
  });
});

describe('data sets', () => {
  test('a new set starts as the layers are, changed by name', () => {
    const { photo, ids } = withVariables();
    const made = addDataSet(photo, {
      values: { variable1: 'Hi', badge: 'no' },
    });
    const now = after(photo, made);
    expect(now.variables?.sets?.[0]).toMatchObject({
      name: 'Data Set 1',
      values: {
        [ids[0] ?? '']: 'Hi',
        [ids[1] ?? '']: false,
        [ids[2] ?? '']: 'beach',
      },
    });
    const changed = after(
      now,
      changeDataSet(now, 'Data Set 1', {
        name: 'Summer',
        values: { photo: 'pool' },
      }),
    );
    expect(changed.variables?.sets?.[0]).toMatchObject({
      name: 'Summer',
      values: { [ids[2] ?? '']: 'pool' },
    });
    expect(changeDataSet(changed, 'Summer', { name: 'Summer' })).toBe(null);
    expect(
      after(changed, removeDataSet(changed, 'Summer')).variables?.sets,
    ).toEqual([]);
  });

  test('come in from a sheet: its first row names the variables', () => {
    const { photo } = withVariables();
    const sheet = [
      'variable1,badge,photo,price',
      'Spring,visible,garden,10',
      '"Autumn, late",invisible,forest,12',
    ].join('\n');
    const made = importDataSets(photo, sheet);
    expect(made?.result).toEqual({ sets: 2, unknown: ['price'] });
    const now = after(photo, made);
    expect(now.variables?.sets?.map((set) => set.name)).toEqual([
      'Data Set 1',
      'Data Set 2',
    ]);
    const added = after(now, importDataSets(now, sheet, { replace: false }));
    expect(added.variables?.sets?.map((set) => set.name)).toEqual([
      'Data Set 1',
      'Data Set 2',
      'Data Set 3',
      'Data Set 4',
    ]);
    expect(importDataSets(design, sheet)).toBe(null);
  });

  test('applying one sets each layer, one undo', () => {
    const { photo } = withVariables();
    const now = after(
      photo,
      importDataSets(photo, 'variable1\tbadge\tphoto\nAutumn\tfalse\tForest'),
    );
    const pictures: Record<string, string> = { forest: 'p-forest' };
    const made = applyDataSet(
      now,
      'Data Set 1',
      (value) => pictures[value.toLowerCase()] ?? null,
    );
    expect(made?.label).toBe('Apply data set');
    expect(made?.result.missing).toEqual([]);
    const applied = after(now, made);
    expect(stepOf(applied, text.id)?.values.text).toBe('Autumn');
    expect(applied.groups[groupOf(applied, shape.id)].enabled).toBe(false);
    expect(stepOf(applied, image.id)?.values.photos).toEqual(['p-forest']);
    // The same again changes nothing.
    expect(
      applyDataSet(
        applied,
        'Data Set 1',
        (value) => pictures[value.toLowerCase()] ?? null,
      ),
    ).toBe(null);
  });

  test('says which it couldn’t apply', () => {
    const { photo } = withVariables();
    const now = after(
      photo,
      importDataSets(photo, 'variable1,photo\nAutumn,nowhere'),
    );
    const made = applyDataSet(now, 'Data Set 1', () => null);
    expect(made?.result.missing).toEqual(['photo']);
    expect(stepOf(after(now, made), text.id)?.values.text).toBe('Autumn');
  });

  test('are kept in the file', () => {
    const { photo } = withVariables();
    const now = after(photo, addDataSet(photo, { name: 'A' }));
    const read = readDocument(JSON.parse(JSON.stringify(savedDocument(now))));
    expect(read.variables).toEqual(now.variables);
  });
});
