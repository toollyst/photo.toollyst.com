import type { AreaAnswer } from '@photo/engine';
import { describe, expect, test } from 'vitest';

import type { ModelItemView } from '../../src';
import { createMemoryWindow, type MemoryWindow, seenIn } from '../../testing';
import { connectAgent } from '../connect';

const SELECT = {
  photoId: null,
  how: 'replace',
  xy: null,
  tolerance: null,
  contiguous: null,
  layerId: null,
  range: null,
  colors: null,
  strokes: null,
  channel: null,
  mask: null,
  people: null,
};

const item = (id: string, bytes: number, onDevice = true): ModelItemView => ({
  item: id,
  name: { objects: 'Objects', people: 'People', faces: 'Faces' }[id] ?? id,
  does: '',
  features: [],
  model: id,
  license: 'MIT',
  bytes,
  onDevice,
  update: false,
});

async function setUp({ onDevice = true } = {}) {
  const window = createMemoryWindow();
  window.modelItems_ = [
    item('objects', 155_610_424, onDevice),
    item('people', 16_371_837, onDevice),
    item('faces', 3_758_596, onDevice),
    item('names', 175_538_293, onDevice),
  ];
  const agent = await connectAgent(window, 'auto');
  const shape = (at: MemoryWindow = window) =>
    at.committed.get('beach.jpg')?.area?.parts.at(-1)?.shape;
  return { window, ...agent, shape };
}

describe('selecting what is found at a place', () => {
  test('takes the thing at a point, more or less of it, and keeps where it was', async () => {
    const { call, shape } = await setUp();
    const { data } = await call('select_area', {
      ...SELECT,
      kind: 'object',
      xy: [0.4, 0.5],
    });
    expect(data.area.shapes).toBe('object (part) at 0.4, 0.5');
    expect(shape()).toEqual({
      kind: 'object',
      at: { x: 0.4, y: 0.5 },
      take: 'part',
      rect: { x: 0.25, y: 0.25, width: 0.5, height: 0.5 },
      upTo: 'photo',
    });
    await call('select_area', {
      ...SELECT,
      kind: 'object',
      xy: [0.4, 0.5],
      take: 'whole',
    });
    expect(shape()).toMatchObject({ take: 'whole', rect: { x: 0.1 } });
    // A box is one, as before.
    await call('select_area', {
      ...SELECT,
      kind: 'object',
      xy: [0.1, 0.1, 0.2, 0.2],
    });
    expect(shape()).not.toHaveProperty('at');
    await expect(
      call('select_area', { ...SELECT, kind: 'object', xy: [0.1, 0.1, 0.2] }),
    ).rejects.toThrow('a point [x, y] or a box');
  });

  test('keeps one person’s box and the color picked', async () => {
    const { call, shape } = await setUp();
    const { data } = await call('select_area', {
      ...SELECT,
      kind: 'people',
      people: { person: 2, parts: ['hair'] },
    });
    expect(data.area.shapes).toBe('people (person 2: hair)');
    expect(shape()).toMatchObject({ person: 1, box: { x: 0.6 } });
    await expect(
      call('select_area', {
        ...SELECT,
        kind: 'people',
        people: { person: 3, parts: null },
      }),
    ).rejects.toThrow('Nothing was found there');
    const picked = await call('select_area', {
      ...SELECT,
      kind: 'color',
      xy: [0.5, 0.5],
      tolerance: 60,
    });
    expect(picked.data.area.shapes).toBe(
      'color #102030 at 0.5, 0.5 (tolerance 60)',
    );
    expect(shape()).toMatchObject({ color: '#102030' });
    // A layer's live mask looks as it is drawn: nothing is asked of it.
    const { stepId } = (
      await call('add_layer', {
        photoId: null,
        toolId: 'layer:adjust',
        values: {},
        layerId: null,
      })
    ).data;
    await call('select_area', {
      ...SELECT,
      kind: 'color',
      xy: [0.5, 0.5],
      mask: stepId,
    });
  });

  test('finds things by their name, from left to right, and selects all of them or those chosen', async () => {
    const { window, call, shape } = await setUp();
    const { data } = await call('find_things', {
      photoId: null,
      words: '컵',
    });
    expect(data).toEqual({
      things: [
        {
          thing: 1,
          box: { x: 0.2, y: 0.5, width: 0.1, height: 0.2 },
          sure: 0.4,
        },
        {
          thing: 2,
          box: { x: 0.6, y: 0.5, width: 0.1, height: 0.2 },
          sure: 0.81,
        },
      ],
    });
    expect(shape()).toBeUndefined();
    const all = await call('select_area', {
      ...SELECT,
      kind: 'named',
      words: 'cup',
    });
    expect(all.data.area.shapes).toBe('named “cup” (2 of 2)');
    const one = await call('select_area', {
      ...SELECT,
      kind: 'named',
      words: 'cup',
      which: [2],
    });
    expect(one.data.area.shapes).toBe('named “cup” (1 of 2)');
    expect(shape()).toMatchObject({
      kind: 'named',
      words: 'cup',
      boxes: [{ x: 0.2, off: true }, { x: 0.6 }],
      upTo: 'photo',
    });
    expect(window.committed.get('beach.jpg')?.area?.parts).toHaveLength(1);
  });

  test('asked for in a color, leaves out those of another, to be put back', async () => {
    const { call, shape } = await setUp();
    const { data } = await call('select_area', {
      ...SELECT,
      kind: 'named',
      words: 'red cup',
    });
    expect(data.area.shapes).toBe('named “red cup” (1 of 2)');
    expect(shape()).toMatchObject({ boxes: [{ off: true }, { x: 0.6 }] });
  });

  test('says so when nothing is called that, or there are fewer', async () => {
    const { call, shape } = await setUp();
    const none = await call('find_things', { photoId: null, words: 'zebra' });
    expect(none.data).toEqual({
      things: [],
      note: 'Nothing called zebra was found.',
    });
    const named = { ...SELECT, kind: 'named' };
    await expect(
      call('select_area', { ...named, words: 'zebra' }),
    ).rejects.toThrow('Nothing called zebra was found');
    await expect(
      call('select_area', { ...named, words: 'cup', which: [3] }),
    ).rejects.toThrow('There is no thing 3: 2 found');
    await expect(call('select_area', named)).rejects.toThrow('needs words');
    expect(shape()).toBeUndefined();
  });

  test('says the values of what is selected', async () => {
    const { call } = await setUp();
    await call('select_area', {
      ...SELECT,
      kind: 'depth',
      xy: [10, 45],
      tolerance: 5,
    });
    const { data } = await call('get_photo', { photoId: null, detail: null });
    expect(data.area.shapes).toBe('depth 10–45 (fade 5)');
  });
});

describe('a model that is not on the device', () => {
  test('is downloaded, and a script is told at once, never made to wait', async () => {
    const { window, run, shape } = await setUp({ onDevice: false });
    let got: (() => void) | null = null;
    const asked: string[] = [];
    window.manageModel = (_context, id) => {
      asked.push(id);
      return new Promise<void>((resolve) => {
        got = resolve;
      });
    };
    const select =
      "return await photo.selectArea({ kind: 'object', how: 'replace', xy: [0.4, 0.5] })";
    const from = performance.now();
    const first = await run(select);
    expect(performance.now() - from).toBeLessThan(1000);
    expect(first.result.isError).toBe(true);
    expect(first.text).toContain('Objects');
    expect(first.text).toContain('155.6 MB');
    expect(first.text).toContain('photo.models()');
    expect(asked).toEqual(['objects']);
    expect(shape()).toBeUndefined();
    // Here by now: the same call selects.
    window.modelItems_ = window.modelItems_.map((each) => ({
      ...each,
      onDevice: true,
    }));
    (got as (() => void) | null)?.();
    expect((await run(select)).result.isError).toBeFalsy();
    expect(shape()).toMatchObject({ kind: 'object', take: 'part' });
  });

  test('is waited for by a call of its own, people’s two', async () => {
    const { window, call, shape } = await setUp({ onDevice: false });
    const asked: string[] = [];
    window.manageModel = async (_context, id) => {
      asked.push(id);
    };
    await call('select_area', {
      ...SELECT,
      kind: 'people',
      people: { person: 1, parts: null },
    });
    expect(asked).toEqual(['people', 'faces']);
    expect(shape()).toMatchObject({ kind: 'people', person: 0 });
    // The sky keeps nothing: selected at once, its model asked for as it is drawn.
    await call('select_area', { ...SELECT, kind: 'sky' });
    expect(asked).toEqual(['people', 'faces']);
  });
});

test('an answer that comes once the script is over changes nothing', async () => {
  const { window, run, attempt, shape } = await setUp();
  let answer: ((value: AreaAnswer) => void) | null = null;
  const waiting = new Promise<void>((asked) => {
    window.answers = ({ ask }) => {
      asked();
      return new Promise<AreaAnswer>((resolve) => {
        answer = () => resolve(seenIn(ask));
      });
    };
  });
  const script = run(
    "await photo.selectArea({ kind: 'object', how: 'replace', xy: [0.4, 0.5] })",
    1,
  );
  await waiting;
  expect((await script).result.isError).toBe(true);
  (answer as unknown as () => void)();
  // Everything the tool still has to do is done.
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(shape()).toBeUndefined();
  // One whose script goes on is made.
  window.answers = async ({ ask }) => seenIn(ask);
  const { result } = await attempt('select_area', {
    ...SELECT,
    kind: 'object',
    xy: [0.4, 0.5],
  });
  expect(result.isError).toBeFalsy();
  expect(shape()).toMatchObject({ kind: 'object' });
});
