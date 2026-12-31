import { describe, expect, it } from 'vitest';

import {
  filterItems,
  keepWorks,
  type LibraryItem,
  mergePeople,
  NO_INFO,
  NO_PEOPLE,
  nameFaces,
  type PeopleIndex,
  peopleIn,
  peopleList,
  putFaces,
  readFilter,
  readPeople,
  removeFaces,
  removePerson,
  renamePerson,
  suggestedPerson,
  unnamedGroups,
  unnameFaces,
} from '../../src';

/** A face's vector: mostly along axis `who`, a little along `tilt`. */
const face = (who: number, tilt = 0) => {
  const vector = new Array(8).fill(0);
  vector[who] = 1;
  vector[7] = tilt;
  return vector;
};

const box = (x: number) => ({ x, y: 0.2, width: 0.2, height: 0.3 });

/** Ann (axis 0) in a and b, Bo (axis 1) in b, a stranger (axis 2) in c. */
function found(): PeopleIndex {
  let index = putFaces(NO_PEOPLE, 'a', [{ box: box(0.1), vector: face(0) }], 1);
  index = putFaces(
    index,
    'b',
    [
      { box: box(0.1), vector: face(0, 0.2) },
      { box: box(0.6), vector: face(1) },
    ],
    2,
  );
  return putFaces(index, 'c', [{ box: box(0.4), vector: face(2) }], 3);
}

const ref = (index: PeopleIndex, work: string, at = 0) => ({
  work,
  face: index.faces[work][at].id,
});

describe('people', () => {
  it('group unnamed faces by likeness, the biggest first', () => {
    const groups = unnamedGroups(found());
    expect(groups.map((group) => group.faces.map((each) => each.work))).toEqual(
      [['a', 'b'], ['b'], ['c']],
    );
    expect(groups.every((group) => group.suggested === null)).toBe(true);
  });

  it('name faces, suggest that name for look-alikes, and find who is in a photo', () => {
    const index = found();
    const named = nameFaces(index, [ref(index, 'a')], '  Ann ');
    if (!named) throw new Error('not named');
    expect(named.person.name).toBe('Ann');
    expect(peopleIn(named.index, 'a')).toEqual(['Ann']);
    expect(peopleIn(named.index, 'b')).toEqual([]);
    // Ann's other face is suggested as her; Bo's and the stranger's are not.
    const groups = unnamedGroups(named.index);
    expect(
      groups.map((group) => [group.faces[0].work, group.suggested?.name]),
    ).toEqual([
      ['b', 'Ann'],
      ['b', undefined],
      ['c', undefined],
    ]);
    expect(suggestedPerson(named.index, face(1))).toBeNull();
    // The same name (any case) is the same person.
    const again = nameFaces(named.index, [ref(index, 'b', 0)], 'ann');
    expect(again?.person.id).toBe(named.person.id);
    expect(again?.index.people).toHaveLength(1);
    expect(
      peopleList(again?.index ?? NO_PEOPLE).map((each) => [
        each.person.name,
        each.works,
        each.faces,
      ]),
    ).toEqual([['Ann', ['a', 'b'], 2]]);
    expect(nameFaces(index, [ref(index, 'a')], '   ')).toBeNull();
    expect(nameFaces(index, [{ work: 'a', face: 'none' }], 'Ann')).toBeNull();
  });

  it('keep names when a photo is looked at again', () => {
    const index = found();
    const named = nameFaces(index, [ref(index, 'b', 1)], 'Bo')?.index;
    if (!named) throw new Error('not named');
    const again = putFaces(
      named,
      'b',
      [
        { box: { ...box(0.61), width: 0.19 }, vector: face(1, 0.05) },
        { box: box(0.1), vector: face(0, 0.2) },
      ],
      9,
    );
    expect(again.faces.b[0]).toMatchObject({
      id: named.faces.b[1].id,
      person: named.faces.b[1].person,
    });
    expect(again.faces.b[1].person).toBeUndefined();
    expect(again.scanned.b).toBe(9);
    // A different face where Bo was is not Bo.
    const other = putFaces(named, 'b', [{ box: box(0.6), vector: face(3) }], 9);
    expect(other.faces.b[0].person).toBeUndefined();
  });

  it('unname, remove faces, rename, merge and remove people', () => {
    const index = found();
    const ann = nameFaces(index, [ref(index, 'a')], 'Ann');
    const bo = ann && nameFaces(ann.index, [ref(index, 'b', 1)], 'Bo');
    if (!ann || !bo) throw new Error('not named');
    expect(peopleIn(bo.index, 'b')).toEqual(['Bo']);
    const unnamed = unnameFaces(bo.index, [ref(index, 'b', 1)]);
    expect(peopleIn(unnamed ?? bo.index, 'b')).toEqual([]);
    const removed = removeFaces(bo.index, [ref(index, 'c')]);
    expect(removed?.faces.c).toEqual([]);
    // Renamed to a name another has, the two become one.
    const merged = renamePerson(bo.index, bo.person.id, 'ANN');
    expect(merged?.people.map((each) => each.name)).toEqual(['Ann']);
    expect(peopleIn(merged ?? NO_PEOPLE, 'b')).toEqual(['Ann']);
    expect(
      renamePerson(bo.index, bo.person.id, 'Bob')?.people.map((p) => p.name),
    ).toEqual(['Ann', 'Bob']);
    expect(renamePerson(bo.index, bo.person.id, 'Bo')).toBeNull();
    expect(
      mergePeople(bo.index, [ann.person.id], bo.person.id)?.people,
    ).toEqual([bo.person]);
    const gone = removePerson(bo.index, ann.person.id);
    expect(gone?.people).toEqual([bo.person]);
    expect(peopleIn(gone ?? bo.index, 'a')).toEqual([]);
    expect(removePerson(bo.index, 'none')).toBeNull();
  });

  it('read back what was kept, leaving out what is damaged and removed works', () => {
    const index = found();
    const named = nameFaces(index, [ref(index, 'a')], 'Ann')?.index;
    const kept = JSON.parse(JSON.stringify(named));
    expect(readPeople(kept)).toEqual(named);
    kept.faces.a.push({ id: 'x', box: null, vector: [1] });
    kept.faces.b[0].person = 'nobody';
    const read = readPeople(kept);
    expect(read.faces.a).toHaveLength(1);
    expect(read.faces.b[0].person).toBeUndefined();
    expect(readPeople(null)).toEqual(NO_PEOPLE);
    expect(Object.keys(keepWorks(index, ['a', 'c']).faces)).toEqual(['a', 'c']);
  });

  it('find photos by who is in them', () => {
    const item = (id: string, people: string[]): LibraryItem => ({
      id,
      name: `${id}.jpg`,
      createdAt: 0,
      updatedAt: 0,
      edited: false,
      info: NO_INFO,
      file: null,
      people,
    });
    const items = [item('a', ['Ann']), item('b', ['Ann', 'Bo']), item('c', [])];
    const ids = (filter: unknown) =>
      filterItems(items, readFilter(filter), 0).map((each) => each.id);
    expect(ids({ people: ['ann'] })).toEqual(['a', 'b']);
    expect(ids({ people: ['Ann', 'Bo'] })).toEqual(['b']);
    expect(ids({ text: 'bo' })).toEqual(['b']);
  });
});
