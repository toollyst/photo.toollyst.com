import { selectArea, usePhotoStore } from '@photo/editor';
import { beforeEach, describe, expect, test } from 'vitest';

import { depthRound } from '../src/features/area-tools/model/find';
import {
  FIND_START,
  findValues,
  setFindValues,
} from '../src/features/area-tools/model/find-values';

/*
 * The values of the tools that find: what they show is what was picked
 * last by, and what the next press goes by; changing one changes both.
 */

const store = () => usePhotoStore.getState();
const undos = () => store().undoStack.p?.length ?? 0;

beforeEach(() => {
  usePhotoStore.setState({ photos: {}, order: [], tabs: [], undoStack: {} });
  const blob = new Blob();
  store().addPhotos([
    {
      id: 'p',
      name: 'p',
      source: {
        blob,
        url: '',
        thumbUrl: '',
        thumbBlob: blob,
        width: 100,
        height: 100,
        type: 'image/png',
        size: 0,
      },
      steps: [],
      groups: {},
      selection: { kind: 'output' },
      createdAt: 0,
      updatedAt: 0,
    },
  ]);
  setFindValues('p', 'color', FIND_START.color);
  setFindValues('p', 'depth', FIND_START.depth);
});

const color = (tolerance: number) =>
  ({ kind: 'color', x: 0.5, y: 0.5, tolerance, contiguous: true }) as const;

describe('the values of what is found', () => {
  test('are those set, until something of the kind is picked: then its own', () => {
    expect(findValues('p', 'color').tolerance).toBe(32);
    selectArea('p', color(10));
    expect(findValues('p', 'color').tolerance).toBe(10);
    // Of another kind picked last, they are as they were set.
    expect(findValues('p', 'depth')).toEqual(FIND_START.depth);
    selectArea('p', {
      kind: 'rect',
      rect: { x: 0, y: 0, width: 1, height: 1 },
    });
    expect(findValues('p', 'color').tolerance).toBe(32);
  });

  test('change what was picked last alone, and are the next one’s', () => {
    selectArea('p', { kind: 'sky' });
    selectArea('p', color(32), 'add');
    const before = undos();
    expect(setFindValues('p', 'color', { tolerance: 60 })).toBe(true);
    const parts = store().photos.p?.area?.parts ?? [];
    expect(parts.map(({ shape }) => shape.kind)).toEqual(['sky', 'color']);
    expect(parts[1].shape).toMatchObject({ tolerance: 60 });
    expect(undos()).toBe(before + 1);
    selectArea('p', { kind: 'sky' });
    expect(findValues('p', 'color').tolerance).toBe(60);
  });

  test('are only set, and no edit, when nothing of the kind was picked', () => {
    selectArea('p', { kind: 'sky' });
    const before = undos();
    expect(setFindValues('p', 'depth', { near: 5, far: 9 })).toBe(false);
    expect(undos()).toBe(before);
    expect(findValues('p', 'depth')).toMatchObject({ near: 5, far: 9 });
  });
});

test('a depth pressed is in the middle of a range as wide as it was, as far as there is room', () => {
  const range = { near: 0, far: 20, feather: 10 };
  expect(depthRound(range, 50)).toEqual({ near: 40, far: 60, feather: 10 });
  expect(depthRound(range, 3)).toEqual({ near: 0, far: 20, feather: 10 });
  expect(depthRound(range, 99)).toEqual({ near: 80, far: 100, feather: 10 });
});
