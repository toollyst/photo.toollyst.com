import type { FileStore, Platform } from '@photo/platform';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/** The work writer: fails for the ids in `failing`, as a full disk would. */
const failing = new Set<string>();
const written: string[] = [];
let kept = true;

vi.mock('../../src/entities/work', () => ({
  readWorkRecordOf: async () => null,
  workFromHistory: (meta: { id: string }) => ({
    record: { id: meta.id, assets: [], thumb: null },
    document: {},
    thumbFile: 'thumb.png',
  }),
  writeWork: async ({ record }: { record: { id: string } }) => {
    if (failing.has(record.id)) throw new Error('The disk is full.');
    written.push(record.id);
  },
  worksKept: () => kept,
}));

const { migratePhotoHistory } = await import(
  '../../src/features/works/lib/migrate-history'
);
const { registerPlatform } = await import('../../src/shared/platform');

/** A file store in memory, by path. */
function store() {
  const files = new Map<string, Blob>();
  const under = (path: string) => (name: string) =>
    name === path || name.startsWith(`${path}/`);
  const files_: Pick<FileStore, 'read' | 'write' | 'remove' | 'folders'> = {
    read: async (path) => {
      const blob = files.get(path);
      return blob ? new File([blob], path) : null;
    },
    write: async (path, data) => {
      files.set(path, typeof data === 'string' ? new Blob([data]) : data);
    },
    remove: async (path) => {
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
  return { files, store: files_ };
}

describe('the old photo history becomes works', () => {
  let files: Map<string, Blob>;

  beforeEach(async () => {
    failing.clear();
    written.length = 0;
    kept = true;
    const made = store();
    files = made.files;
    registerPlatform({ files: made.store } as unknown as Platform);
    for (const id of ['a', 'b']) {
      await made.store.write(
        `history/photos/${id}/meta.json`,
        JSON.stringify({ id }),
      );
      await made.store.write(`history/photos/${id}/source`, 'the photo');
    }
  });

  const has = (path: string) =>
    [...files.keys()].some((name) => name.startsWith(path));

  it('removes each photo only once its work is written (RT-56)', async () => {
    failing.add('b');
    expect(await migratePhotoHistory()).toBe(1);
    expect(written).toEqual(['a']);
    expect(has('history/photos/a/')).toBe(false);
    // The work failed: its copy may be the only one (a pasted photo).
    expect(has('history/photos/b/source')).toBe(true);
  });

  it('removes the history once every photo is a work', async () => {
    expect(await migratePhotoHistory()).toBe(2);
    expect(files.size).toBe(0);
  });

  it('leaves the history alone while works are not kept', async () => {
    kept = false;
    expect(await migratePhotoHistory()).toBe(0);
    expect(written).toEqual([]);
    expect(has('history/photos/a/source')).toBe(true);
    expect(has('history/photos/b/source')).toBe(true);
  });
});
