import { NO_INFO } from '@photo/doc';
import { describe, expect, test } from 'vitest';

import { createMemoryWindow, type MemoryWindow } from '../../testing';
import { connectAgent } from '../connect';

const PEOPLE = {
  workIds: null,
  faces: null,
  name: null,
  personIds: null,
};

const work = (id: string): MemoryWindow['recent'][number] => ({
  id,
  name: `${id}.jpg`,
  editedAt: 0,
  editedBy: null,
  width: 10,
  height: 10,
  open: false,
  photo: 'file',
  createdAt: 0,
  edited: false,
  info: NO_INFO,
  file: null,
});

/** A face's vector along axis `who`. */
const vector = (who: number, tilt = 0) =>
  Array.from({ length: 8 }, (_, i) => (i === who ? 1 : i === 7 ? tilt : 0));
const box = (x: number) => ({ x, y: 0.2, width: 0.2, height: 0.3 });

describe('People view for agents', () => {
  test('finds faces, groups look-alikes, names them, and finds photos by who is in them', async () => {
    const window = createMemoryWindow();
    window.recent = [work('a'), work('b'), work('c')];
    window.faces_ = {
      a: [{ box: box(0.1), vector: vector(0) }],
      b: [
        { box: box(0.1), vector: vector(0, 0.2) },
        { box: box(0.6), vector: vector(1) },
      ],
      c: [],
    };
    const { call, attempt } = await connectAgent(window, 'auto');
    const found = await call('people', { ...PEOPLE, action: 'find' });
    expect(found.data).toMatchObject({
      scanned: ['a', 'b', 'c'],
      faces: 3,
      looked: 3,
      people: [],
    });
    const [ann, bo] = found.data.unnamed as {
      faces: { workId: string; faceId: string }[];
    }[];
    expect(ann.faces.map((face) => face.workId)).toEqual(['a', 'b']);
    expect(bo.faces.map((face) => face.workId)).toEqual(['b']);

    // Naming one face suggests the name for the other.
    const named = await call('people', {
      ...PEOPLE,
      action: 'name',
      faces: [ann.faces[0]],
      name: 'Ann',
    });
    expect(named.data).toMatchObject({
      name: 'Ann',
      people: [{ name: 'Ann', workIds: ['a'], faces: 1 }],
      unnamed: [
        { faces: [{ workId: 'b' }], suggested: { name: 'Ann' } },
        { faces: [{ workId: 'b' }] },
      ],
    });
    await call('people', {
      ...PEOPLE,
      action: 'name',
      faces: [ann.faces[1]],
      name: 'ann',
    });
    const photo = await call('people', {
      ...PEOPLE,
      action: 'photo',
      workIds: ['b'],
    });
    expect(photo.data.faces).toMatchObject([{ name: 'Ann' }, {}]);

    const recent = await call('list_recent', {
      name: null,
      limit: null,
      filter: { people: ['Ann'] },
    });
    expect(
      (recent.data.works as { workId: string }[]).map((each) => each.workId),
    ).toEqual(['a', 'b']);

    // Looked at already: nothing new unless again.
    const twice = await call('people', { ...PEOPLE, action: 'find' });
    expect(twice.data.scanned).toEqual([]);
    const personId = (named.data.personId as string) ?? '';
    await call('people', {
      ...PEOPLE,
      action: 'rename',
      personIds: [personId],
      name: 'Anna',
    });
    expect(window.people_.people).toEqual([{ id: personId, name: 'Anna' }]);
    await call('people', {
      ...PEOPLE,
      action: 'forget',
      personIds: [personId],
    });
    expect(window.people_.people).toEqual([]);
    const bad = await attempt('people', {
      ...PEOPLE,
      action: 'name',
      faces: [{ workId: 'a', faceId: 'nope' }],
      name: 'X',
    });
    expect(bad.result.isError).toBe(true);
  });

  test('looking only reads', async () => {
    const window = createMemoryWindow();
    const { attempt, call } = await connectAgent(window, 'ask');
    expect((await call('people', { ...PEOPLE, action: 'list' })).data).toEqual({
      people: [],
      unnamed: [],
      looked: 0,
    });
    const refused = await attempt('people', { ...PEOPLE, action: 'find' });
    expect(refused.result.isError).toBe(true);
  });
});
