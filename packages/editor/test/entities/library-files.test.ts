import type { FileStore, Platform } from '@photo/platform';
import { beforeEach, describe, expect, it } from 'vitest';

/*
 * The library's files (collections, stacks, the Keyword List, people): one
 * that is missing reads as empty; one that doesn't read is never written
 * over, so a save can't wipe what it held (RT-73).
 */

const { registerPlatform } = await import('../../src/shared/platform');
const work = await import('../../src/entities/work');

/** Files in memory, by path; `failing` makes reading throw. */
function memoryFiles() {
  const files = new Map<string, string>();
  const state = { failing: false };
  const store: Partial<FileStore> = {
    read: async (path) => {
      if (state.failing) throw new Error('The disk went away.');
      const text = files.get(path);
      return text === undefined ? null : new File([text], path);
    },
    write: async (path, data) => {
      files.set(path, typeof data === 'string' ? data : await data.text());
    },
    remove: async (path) => {
      files.delete(path);
    },
  };
  return { files, state, store };
}

const LISTS = [
  {
    file: 'library/collections.json',
    load: work.loadCollections,
    save: () => work.saveCollections([]),
    reset: () => work.useCollectionsStore.setState({ collections: null }),
    empty: [],
  },
  {
    file: 'library/stacks.json',
    load: work.loadStacks,
    save: () => work.saveStacks([]),
    reset: () => work.useStacksStore.setState({ stacks: null }),
    empty: [],
  },
  {
    file: 'library/keywords.json',
    load: work.loadKeywordList,
    save: () => work.saveKeywordList([]),
    reset: () => work.useKeywordListStore.setState({ list: null }),
    empty: [],
  },
  {
    file: 'library/people.json',
    load: work.loadPeople,
    save: () => work.savePeople({ people: [], faces: {}, scanned: {} }),
    reset: () => work.usePeopleStore.setState({ people: null }),
    empty: undefined,
  },
];

describe('library files (RT-73)', () => {
  let made: ReturnType<typeof memoryFiles>;

  beforeEach(() => {
    made = memoryFiles();
    registerPlatform({ files: made.store } as unknown as Platform);
    for (const list of LISTS) list.reset();
  });

  for (const list of LISTS) {
    it(`${list.file}: missing reads as empty, nothing set aside`, async () => {
      const read = await list.load();
      if (list.empty) expect(read).toEqual(list.empty);
      expect([...made.files.keys()]).toEqual([]);
    });

    it(`${list.file}: one that doesn't read is set aside, never saved over`, async () => {
      made.files.set(list.file, '{ half a file');
      await list.load();
      await list.save();
      const aside = [...made.files].filter(
        ([name, text]) => name !== list.file && text === '{ half a file',
      );
      expect(aside).toHaveLength(1);
      expect(aside[0][0]).toMatch(/^library\//);
    });

    it(`${list.file}: a device that can't read it gives no list to save over`, async () => {
      const kept = list.file.endsWith('people.json') ? '{}' : '[]';
      made.files.set(list.file, kept);
      made.state.failing = true;
      await expect(list.load()).rejects.toThrow();
      made.state.failing = false;
      expect(made.files.get(list.file)).toBe(kept);
    });
  }
});
