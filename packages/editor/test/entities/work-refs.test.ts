import type { FileStore, Platform } from '@photo/platform';
import { beforeEach, describe, expect, it } from 'vitest';

import { keptWorkRefs } from '../../src/entities/work/lib/repository';
import { WORK_VERSION } from '../../src/entities/work/model/types';
import { registerPlatform } from '../../src/shared/platform';

/** A file store in memory, by path; `failing` makes listing throw. */
function memoryFiles() {
  const files = new Map<string, string>();
  const state = { failing: false };
  const store: Pick<FileStore, 'read' | 'write' | 'folders'> = {
    read: async (path) => {
      const text = files.get(path);
      return text === undefined ? null : new File([text], path);
    },
    write: async (path, data) => {
      files.set(path, typeof data === 'string' ? data : await data.text());
    },
    folders: async (path) => {
      if (state.failing) throw new Error('The disk went away.');
      return [
        ...new Set(
          [...files.keys()]
            .filter((name) => name.startsWith(`${path}/`))
            .map((name) => name.slice(path.length + 1).split('/')[0]),
        ),
      ];
    },
  };
  return { store, state };
}

const record = (id: string, ref: string, version: number = WORK_VERSION) =>
  JSON.stringify({
    version,
    id,
    name: `${id}.jpg`,
    createdAt: 1,
    updatedAt: 2,
    width: 10,
    height: 10,
    source: { kind: 'file', ref, name: `${id}.jpg`, type: 'image/jpeg' },
    editedBy: null,
    thumb: null,
    assets: [],
    linked: {},
    edited: false,
  });

describe('the references the kept works hold (RT-57)', () => {
  let made: ReturnType<typeof memoryFiles>;

  beforeEach(async () => {
    made = memoryFiles();
    registerPlatform({ files: made.store } as unknown as Platform);
    await made.store.write('works/a/work.json', record('a', 'ref-a'));
    await made.store.write('works/b/work.json', record('b', 'ref-b'));
  });

  it('are every work’s references', async () => {
    expect(await keptWorkRefs()).toEqual(new Set(['ref-a', 'ref-b']));
  });

  it('are unknown when a work can’t be read', async () => {
    await made.store.write('works/c/work.json', '{ damaged');
    expect(await keptWorkRefs()).toBeNull();
  });

  it('are unknown when a newer app wrote a work', async () => {
    await made.store.write(
      'works/c/work.json',
      record('c', 'ref-c', WORK_VERSION + 1),
    );
    expect(await keptWorkRefs()).toBeNull();
  });

  it('are unknown when the works can’t be listed', async () => {
    made.state.failing = true;
    expect(await keptWorkRefs()).toBeNull();
  });
});
