import type { FileStore, Platform, Settings } from '@photo/platform';
import { beforeEach, describe, expect, it } from 'vitest';

const { setWorksKept } = await import('../../src/features/works');
const { registerPlatform } = await import('../../src/shared/platform');

/** Files in memory, by path; `failing` makes removing throw. */
function memoryFiles() {
  const files = new Map<string, string>();
  const state = { failing: false };
  const under = (path: string) => (name: string) =>
    name === path || name.startsWith(`${path}/`);
  const store: Partial<FileStore> = {
    read: async (path) => {
      const text = files.get(path);
      return text === undefined ? null : new File([text], path);
    },
    write: async (path, data) => {
      files.set(path, typeof data === 'string' ? data : await data.text());
    },
    remove: async (path) => {
      if (state.failing) throw new Error('The disk went away.');
      for (const name of [...files.keys()].filter(under(path))) {
        files.delete(name);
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

/** Settings in memory; `refusing` makes writing throw, as a full disk would. */
function memorySettings() {
  const values = new Map<string, string>();
  const state = { refusing: false };
  const settings: Partial<Settings> = {
    get: (key) => values.get(key) ?? null,
    set: (key, value) => {
      if (state.refusing) throw new Error('Storage is full.');
      values.set(key, value);
    },
    remove: (key) => {
      values.delete(key);
    },
  };
  return { values, state, settings };
}

describe('turning Recent off', () => {
  let made: ReturnType<typeof memoryFiles>;
  let kept: ReturnType<typeof memorySettings>;

  beforeEach(async () => {
    made = memoryFiles();
    kept = memorySettings();
    registerPlatform({
      files: made.store,
      settings: kept.settings,
      photos: { forget: async () => {} },
    } as unknown as Platform);
    // A work whose record is damaged, one with none, and the library.
    await made.store.write?.('works/a/work.json', '{ damaged');
    await made.store.write?.('works/a/assets/pixels', 'pixels of a');
    await made.store.write?.('works/b/assets/pixels', 'pixels of b');
    await made.store.write?.('library/people.json', '{"faces":{"a":[]}}');
  });

  it('leaves nothing of the works on the device (RT-58)', async () => {
    await setWorksKept(false);
    expect([...made.files.keys()]).toEqual([]);
    expect(kept.values.get('toollyst:works')).toBe('off');
  });

  it('says so when the works can’t be removed (RT-58)', async () => {
    made.state.failing = true;
    await expect(setWorksKept(false)).rejects.toThrow();
  });

  it('removes nothing when the device won’t remember it (RT-59)', async () => {
    kept.state.refusing = true;
    await expect(setWorksKept(false)).rejects.toThrow();
    expect(made.files.get('works/b/assets/pixels')).toBe('pixels of b');
  });
});
