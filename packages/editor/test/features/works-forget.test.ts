import type { FileStore, Platform } from '@photo/platform';
import { beforeEach, describe, expect, it } from 'vitest';

const { forgetWork } = await import('../../src/features/works');
const { useCollectionsStore, useStacksStore, useWorksStore } = await import(
  '../../src/entities/work'
);
const { registerPlatform } = await import('../../src/shared/platform');

/** Files in memory, by path; what `failing` names throws when touched. */
function memoryFiles() {
  const files = new Map<string, string>();
  const failing = new Set<string>();
  const check = (path: string) => {
    for (const name of failing) {
      if (path === name || path.startsWith(`${name}/`)) {
        throw new Error('The disk went away.');
      }
    }
  };
  const store: Partial<FileStore> = {
    read: async (path) => {
      check(path);
      const text = files.get(path);
      return text === undefined ? null : new File([text], path);
    },
    write: async (path, data) => {
      check(path);
      files.set(path, typeof data === 'string' ? data : await data.text());
    },
    remove: async (path) => {
      check(path);
      for (const name of [...files.keys()]) {
        if (name === path || name.startsWith(`${path}/`)) files.delete(name);
      }
    },
    folders: async () => [],
  };
  return { files, failing, store };
}

const card = (id: string) =>
  ({ id, name: `${id}.png`, thumbUrl: null }) as never;

describe('Remove from Recent (RT-66)', () => {
  let made: ReturnType<typeof memoryFiles>;

  beforeEach(async () => {
    made = memoryFiles();
    registerPlatform({
      files: made.store,
      // Recent on, as the device has it unless the person turned it off.
      settings: { get: () => null },
      photos: { forget: async () => {} },
    } as unknown as Platform);
    await made.store.write?.('works/a/thumb', 'a small picture');
    useWorksStore.setState({ works: [card('a'), card('b')] });
    // Read from the device each time, as on a new visit.
    useCollectionsStore.setState({ collections: null });
    useStacksStore.setState({ stacks: null });
  });

  it('says all of it went when it did', async () => {
    expect(await forgetWork('a')).toBe(true);
    expect(useWorksStore.getState().works?.map((work) => work.id)).toEqual([
      'b',
    ]);
    expect(made.files.has('works/a/thumb')).toBe(false);
  });

  it('keeps the card when the work itself can’t be removed', async () => {
    made.failing.add('works/a');
    await expect(forgetWork('a')).rejects.toThrow();
    expect(useWorksStore.getState().works?.map((work) => work.id)).toEqual([
      'a',
      'b',
    ]);
  });

  it('is removed, and says something was left, when tidying after it fails', async () => {
    // The work goes; the collections can't be read to take it out of them.
    made.failing.add('library');
    expect(await forgetWork('a')).toBe(false);
    expect(useWorksStore.getState().works?.map((work) => work.id)).toEqual([
      'b',
    ]);
    expect(made.files.has('works/a/thumb')).toBe(false);
  });
});
