import type { PhotoDocument } from '@photo/doc';
import type { FileStore, Platform } from '@photo/platform';
import { beforeEach, describe, expect, it } from 'vitest';

/*
 * Actions are kept in the device's file store, one folder each, so their
 * size is the disk's and not a settings value's (RT-156). A write that
 * fails says why and keeps the recording, to stop again.
 */

const {
  actionFromHistory: fromHistory,
  startRecording,
  stopRecording: stop,
  useActionRecording,
} = await import('../../src/features/actions');
const { changeAction, removeAction, savedAction, savedActions } = await import(
  '../../src/entities/action'
);
const { usePhotoStore } = await import('../../src/entities/photo');
const { registerPlatform } = await import('../../src/shared/platform');

/** Nothing of these draws a file of the person's. */
const noLink = async () => null;
const actionFromHistory = (photoId: string, last: number, name: string) =>
  fromHistory(photoId, { last }, name, noLink);
const stopRecording = () => stop(noLink);
const renameAction = (id: string, name: string) =>
  changeAction(id, (action) => ({ ...action, name }));

/** Files in memory, by path; a write to a path ending in `failing` fails, as on a full disk. */
function memoryFiles() {
  const files = new Map<string, string>();
  const state = { failing: null as string | null };
  const store: Partial<FileStore> = {
    read: async (path) => {
      const text = files.get(path);
      return text === undefined ? null : new File([text], path);
    },
    write: async (path, data) => {
      if (state.failing !== null && path.endsWith(state.failing))
        throw new Error('The disk is full.');
      files.set(path, typeof data === 'string' ? data : await data.text());
    },
    remove: async (path) => {
      for (const name of [...files.keys()]) {
        if (name === path || name.startsWith(`${path}/`)) files.delete(name);
      }
    },
    folders: async (path) => [
      ...new Set(
        [...files.keys()]
          .filter((name) => name.startsWith(`${path}/`))
          .map((name) => name.slice(path.length + 1).split('/'))
          .filter((rest) => rest.length > 1)
          .map((rest) => rest[0]),
      ),
    ],
  };
  return { files, state, store };
}

/** No settings: actions never go there. */
const platformOf = (store: Partial<FileStore>) =>
  ({ files: store }) as unknown as Platform;

const EMPTY: PhotoDocument = {
  steps: [],
  groups: {},
  selection: { kind: 'output' },
};

/** A brush layer with this many points: an undo step as the store keeps it. */
function brushed(points: number) {
  const after: PhotoDocument = {
    ...EMPTY,
    steps: [
      {
        id: 'brush-1',
        toolId: 'layer:brush',
        values: {
          strokes: [
            {
              size: 4,
              points: Array.from({ length: points }, () => Math.random()),
            },
          ],
        },
      } as unknown as PhotoDocument['steps'][number],
    ],
  };
  return { label: 'Add Brush', before: EMPTY, after, at: 0 };
}

function withPhoto(entries: ReturnType<typeof brushed>[]) {
  usePhotoStore.setState({
    photos: { p: {} as never },
    undoStack: { p: entries as never },
  });
}

describe('actions kept on the device (RT-156)', () => {
  let made: ReturnType<typeof memoryFiles>;

  beforeEach(() => {
    made = memoryFiles();
    registerPlatform(platformOf(made.store));
    useActionRecording.setState({ recording: null });
    withPhoto([]);
  });

  it('keeps one past 10 MB, still there after a reload', async () => {
    withPhoto([brushed(600_000)]);
    const action = await actionFromHistory('p', 1, 'Big brush');
    expect(action?.name).toBe('Big brush');
    const bytes = [...made.files.values()].reduce(
      (sum, text) => sum + text.length,
      0,
    );
    expect(bytes).toBeGreaterThan(10_000_000);

    // A new visit: the same files, read again.
    registerPlatform(platformOf({ ...made.store }));
    const listed = await savedActions();
    expect(listed).toEqual([
      {
        id: action?.id,
        name: 'Big brush',
        commands: [{ label: 'Add Brush', on: true }],
      },
    ]);
    const read = await savedAction('big brush');
    expect(JSON.stringify(read?.action)).toBe(JSON.stringify(action));
  }, 60_000);

  it('lists in the order made, renames and forgets', async () => {
    withPhoto([brushed(3)]);
    const first = await actionFromHistory('p', 1, 'One');
    const second = await actionFromHistory('p', 1, 'Two');
    expect((await savedActions()).map((each) => each.name)).toEqual([
      'One',
      'Two',
    ]);
    const renamed = await renameAction(first?.id ?? '', 'First');
    expect(renamed?.name).toBe('First');
    expect((await savedAction(first?.id ?? ''))?.action.name).toBe('First');
    const bring = await removeAction(second?.id ?? '');
    expect((await savedActions()).map((each) => each.name)).toEqual(['First']);
    expect(await removeAction(second?.id ?? '')).toBeNull();
    // Back, where it was in the list.
    await bring?.();
    expect((await savedActions()).map((each) => each.name)).toEqual([
      'First',
      'Two',
    ]);
    expect((await savedAction('two'))?.action).toEqual(second);
  });

  it('keeps a name as long as given, made or renamed (RT-139; was 80)', async () => {
    withPhoto([brushed(3)]);
    const long = `An ${'action with a long name '.repeat(20)}`.trim();
    const made = await actionFromHistory('p', 1, long);
    expect(made?.name).toBe(long);
    const renamed = await renameAction(made?.id ?? '', `${long}!`);
    expect((await savedAction(renamed?.id ?? ''))?.action.name).toBe(
      `${long}!`,
    );
  });

  it('says why it could not keep one, and keeps the recording to stop again', async () => {
    withPhoto([]);
    expect(startRecording('p', 'Look')).toBe(true);
    withPhoto([brushed(3)]);
    made.state.failing = '';
    await expect(stopRecording()).rejects.toThrow(
      'Couldn’t save the action: The disk is full.',
    );
    expect(useActionRecording.getState().recording?.name).toBe('Look');
    expect(await savedActions()).toEqual([]);

    made.state.failing = null;
    const kept = await stopRecording();
    expect(kept?.commands).toHaveLength(1);
    expect(useActionRecording.getState().recording).toBeNull();
    expect((await savedActions()).map((each) => each.name)).toEqual(['Look']);
  });

  it('says why after the fact too, and nothing half-kept is listed', async () => {
    withPhoto([brushed(3)]);
    made.state.failing = 'about.json';
    await expect(actionFromHistory('p', 1, 'Late')).rejects.toThrow(
      'Couldn’t save the action: The disk is full.',
    );
    expect(await savedActions()).toEqual([]);
    expect(made.files.size).toBe(0);
  });

  it('a change that could not be kept leaves the action as it was', async () => {
    withPhoto([brushed(3)]);
    const kept = await actionFromHistory('p', 1, 'Before');
    made.state.failing = 'about.json';
    await expect(renameAction(kept?.id ?? '', 'After')).rejects.toThrow(
      'Couldn’t save the action: The disk is full.',
    );
    made.state.failing = null;
    expect((await savedActions()).map((each) => each.name)).toEqual(['Before']);
    expect((await savedAction(kept?.id ?? ''))?.action.name).toBe('Before');
  });

  it('records nothing when no edit was made', async () => {
    expect(startRecording('p', 'Empty')).toBe(true);
    expect(await stopRecording()).toBeNull();
    expect(useActionRecording.getState().recording).toBeNull();
  });
});
