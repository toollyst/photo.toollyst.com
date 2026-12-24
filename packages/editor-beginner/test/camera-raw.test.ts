import {
  developRawEdit,
  type PhotoDocument,
  type Step,
  settle,
} from '@photo/doc';
import { type Photo, usePhotoStore, usePicked } from '@photo/editor';
import { registerPlatform } from '@photo/editor/platform';
import { beforeEach, expect, test } from 'vitest';

import { addItem, itemById, recentIds } from '../src/features/add-items';
import { useColumn } from '../src/shared/model/column';

// What the column does is by the window's size.
Object.assign(globalThis, { window: { innerWidth: 1280, innerHeight: 800 } });

const raw = itemById('adjustment:raw');
if (!raw) throw new Error('no Camera RAW tile');

const now = () => usePhotoStore.getState().photos.p;

beforeEach(() => {
  const kept = new Map<string, string>();
  registerPlatform({
    settings: {
      get: (key: string) => kept.get(key) ?? null,
      set: (key: string, value: string) => void kept.set(key, value),
    },
  } as unknown as Parameters<typeof registerPlatform>[0]);
  const curve = { id: 'c', toolId: 'layer:curve', enabled: true, values: {} };
  const document: PhotoDocument = {
    steps: [curve as Step],
    groups: {},
    selection: { kind: 'step', stepId: 'c' },
  };
  usePhotoStore.setState({
    photos: { p: { id: 'p', ...document } as Photo },
    order: ['p'],
    activeId: 'p',
  });
  usePicked.getState().pick('p', ['a', 'b']);
  useColumn.setState({ forLayer: false, folded: true });
});

/*
 * Camera RAW is the photo's own values: its tile is the way to them by name,
 * and makes no layer.
 */
test('Camera RAW from the Add sheet: the photo’s values open, nothing is added', async () => {
  const { steps } = now();
  expect(await addItem('p', raw)).toBe(true);
  expect(now().steps).toBe(steps);
  expect(now().selection).toEqual({ kind: 'source' });
  expect(usePicked.getState().ids).toEqual([]);
  expect(useColumn.getState().forLayer).toBe(true);
  expect(recentIds()).toEqual([raw.id]);
});

test('developed already: the same, its step as it was', async () => {
  const edit = developRawEdit(now(), 'linear', { exposure: 1 });
  if (!edit) throw new Error('nothing to develop');
  const document = settle(now(), edit);
  usePhotoStore.setState({ photos: { p: { ...now(), ...document } as Photo } });
  expect(await addItem('p', raw)).toBe(true);
  expect(now().steps).toBe(document.steps);
  expect(now().selection).toEqual({ kind: 'source' });
});
