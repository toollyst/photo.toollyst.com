import {
  developRawEdit,
  type PhotoDocument,
  rawStep,
  type Step,
  settle,
} from '@photo/doc';
import { type Photo, usePhotoStore, usePicked } from '@photo/editor';
import { registerPlatform } from '@photo/editor/platform';
import { beforeEach, describe, expect, test, vi } from 'vitest';

const { develop, origin, told } = vi.hoisted(() => ({
  develop: vi.fn(),
  origin: vi.fn(),
  told: vi.fn(),
}));
// The window's part: the RAW read and developed (its flow is the editor's).
vi.mock('@photo/editor', async (original) => ({
  ...(await original<typeof import('@photo/editor')>()),
  runFeature: develop,
  photoOrigin: origin,
}));
vi.mock('@photo/ui/components/toast', () => ({ toast: { add: told } }));

const { addItem, canDevelop, itemById, recentIds, useDeveloping } =
  await import('../src/features/add-items');

// What a layer added opens is by the window's size.
Object.assign(globalThis, { window: { innerWidth: 1280, innerHeight: 800 } });

const EMPTY: PhotoDocument = {
  steps: [],
  groups: {},
  selection: { kind: 'output' },
};
const raw = itemById('adjustment:raw');
if (!raw) throw new Error('no Camera RAW tile');

const now = () => usePhotoStore.getState().photos.p;
const put = (document: PhotoDocument) =>
  usePhotoStore.setState(({ photos }) => ({
    photos: { ...photos, p: { ...photos.p, ...document } },
  }));

/** The step as the flow puts it in, first of all, the selection as it was. */
function developed(): string {
  const edit = developRawEdit(now(), 'linear', {});
  if (!edit) throw new Error('nothing to develop');
  put(settle(now(), edit));
  return edit.result;
}

beforeEach(() => {
  const kept = new Map<string, string>();
  registerPlatform({
    settings: {
      get: (key: string) => kept.get(key) ?? null,
      set: (key: string, value: string) => void kept.set(key, value),
    },
  } as unknown as Parameters<typeof registerPlatform>[0]);
  develop.mockReset();
  origin.mockReset().mockReturnValue(null);
  told.mockReset();
  usePicked.getState().clear();
  usePhotoStore.setState({
    photos: { p: { id: 'p', ...EMPTY } as Photo },
    order: ['p'],
    activeId: 'p',
  });
});

describe('Camera RAW from the Add sheet', () => {
  test('on for a photo opened from a RAW file, or developed already', () => {
    const from = (name: string, type = '') =>
      origin.mockReturnValue({
        kind: 'file',
        file: new File([], name, { type }),
      });
    expect(canDevelop(now())).toBe(false);
    from('photo.jpg', 'image/jpeg');
    expect(canDevelop(now())).toBe(false);
    origin.mockReturnValue({ kind: 'canvas', background: null });
    expect(canDevelop(now())).toBe(false);
    from('SHOT.ARW');
    expect(canDevelop(now())).toBe(true);
    expect(origin).toHaveBeenLastCalledWith('p');
    // Its RAW can't be found again: the step it has is still there to pick.
    origin.mockReturnValue(null);
    developed();
    expect(canDevelop(now())).toBe(true);
  });

  test('develops once however often it is pressed, then its step is picked alone', async () => {
    let finish = () => {};
    develop.mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = () => resolve({ done: true, result: developed() });
        }),
    );
    usePicked.getState().pick('p', ['a', 'b']);
    const first = addItem('p', raw);
    expect(useDeveloping.getState().ids).toEqual(['p']);
    expect(await addItem('p', raw)).toBe(false);
    finish();
    expect(await first).toBe(true);
    expect(develop).toHaveBeenCalledTimes(1);
    expect(now().selection).toEqual({
      kind: 'step',
      stepId: rawStep(now())?.id,
    });
    expect(usePicked.getState().ids).toEqual([]);
    expect(useDeveloping.getState().ids).toEqual([]);
    expect(recentIds()).toEqual([raw.id]);
  });

  test('there already: picked, none added', async () => {
    const id = developed();
    usePicked.getState().pick('p', ['a', 'b']);
    expect(await addItem('p', raw)).toBe(true);
    expect(develop).not.toHaveBeenCalled();
    expect(now().steps).toHaveLength(1);
    expect(now().selection).toEqual({ kind: 'step', stepId: id });
    expect(usePicked.getState().ids).toEqual([]);
  });

  test('something else picked meanwhile stays picked', async () => {
    const other = { id: 'x', toolId: 'layer:blur' } as Step;
    for (const pick of [
      () => put({ ...now(), selection: { kind: 'source' } }),
      () => usePicked.getState().pick('p', ['x', 'y']),
    ]) {
      put({
        ...EMPTY,
        steps: [{ ...other, enabled: true, values: {} }] as Step[],
      });
      usePicked.getState().clear();
      develop.mockImplementation(async () => {
        pick();
        return { done: true, result: developed() };
      });
      expect(await addItem('p', raw)).toBe(true);
      expect(now().selection.kind).not.toBe('step');
    }
    expect(usePicked.getState().ids).toEqual(['x', 'y']);
  });

  test('a RAW that can’t be read: says why, the photo as it was, not a recent one', async () => {
    for (const fail of [
      async () => ({ done: false, problem: { problem: 'not-raw' } }),
      async () => {
        throw new Error('gone');
      },
    ]) {
      told.mockReset();
      develop.mockImplementation(fail);
      const before = now();
      expect(await addItem('p', raw)).toBe(false);
      expect(told).toHaveBeenCalledTimes(1);
      expect(now()).toBe(before);
      expect(useDeveloping.getState().ids).toEqual([]);
    }
    expect(recentIds()).toEqual([]);
  });
});
