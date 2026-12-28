import type { FileStore, Platform } from '@photo/platform';
import { beforeEach, describe, expect, it } from 'vitest';

import { useWorksStore } from '../../src/entities/work';
import { registerPlatform } from '../../src/shared/platform';
import { importPhotos } from '../../src/widgets/import-photos';

/*
 * What an import leaves on the device: works that point at the person's
 * files, whole or not at all.
 */

/** Files in memory, by path; `room` is how many more it takes. */
function memoryFiles() {
  const files = new Map<string, Blob>();
  const state = { room: Number.POSITIVE_INFINITY };
  const store: Partial<FileStore> = {
    read: async (path) => {
      const blob = files.get(path);
      return blob ? new File([blob], path) : null;
    },
    write: async (path, data) => {
      if (state.room <= 0) throw new Error('No space left.');
      state.room -= 1;
      files.set(path, new Blob([data]));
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
          .map((name) => name.slice(path.length + 1).split('/')[0]),
      ),
    ],
  };
  return { files, state, store };
}

const photo = (name: string, modified = 1) =>
  new File([name], name, { type: 'image/jpeg', lastModified: modified });

const look = async () => ({
  small: new Blob(['small'], { type: 'image/webp' }),
  size: { width: 560, height: 373 },
  photo: { width: 6000, height: 4000 },
});

let made: ReturnType<typeof memoryFiles>;
const works = () => useWorksStore.getState().works ?? [];
const folders = () => made.store.folders?.('works');

beforeEach(() => {
  made = memoryFiles();
  registerPlatform({
    files: made.store,
    settings: { get: () => null, set: () => {}, remove: () => {} },
    photos: {
      remember: async (file: File) => `at/${file.name}`,
      forget: async () => {},
    },
  } as unknown as Platform);
  useWorksStore.setState({ works: [] });
});

describe('importPhotos', () => {
  it('keeps where each photo is, a small picture and that it wasn’t opened', async () => {
    const done = await importPhotos([photo('b.jpg'), photo('a.jpg')], { look });
    expect(done.imported.map(({ name }) => name)).toEqual(['b.jpg', 'a.jpg']);
    const [{ id }] = done.imported;
    const record = JSON.parse(
      await (made.files.get(`works/${id}/work.json`) as Blob).text(),
    );
    expect(record).toMatchObject({
      unopened: true,
      width: 6000,
      height: 4000,
      thumb: { width: 560, height: 373 },
      source: { kind: 'file', ref: 'at/b.jpg', name: 'b.jpg' },
      edited: false,
    });
    // The photo itself is nowhere in it.
    for (const blob of made.files.values()) {
      expect(await blob.text()).not.toBe('b.jpg');
    }
    expect(works()).toHaveLength(2);
  });

  it('leaves out what is here, and a second of the same file', async () => {
    await importPhotos([photo('a.jpg')], { look });
    const done = await importPhotos(
      [photo('a.jpg'), photo('a.jpg', 2), photo('c.jpg'), photo('c.jpg')],
      { look },
    );
    expect(done.imported.map(({ name }) => name)).toEqual(['a.jpg', 'c.jpg']);
    expect(done.duplicates).toEqual(['a.jpg', 'c.jpg']);
  });

  it('names files that are no photos, and goes on', async () => {
    const done = await importPhotos(
      [photo('a.jpg'), photo('bad.jpg'), new File(['x'], 'notes.txt')],
      {
        look: async (file) => {
          if (file.name === 'bad.jpg') throw new Error('no picture');
          return look();
        },
      },
    );
    expect(done.imported).toHaveLength(1);
    expect(done.failed.sort()).toEqual(['bad.jpg', 'notes.txt']);
    expect(done.stopped).toBeUndefined();
  });

  it('stopped, keeps what came in whole and takes no more', async () => {
    const stop = new AbortController();
    let looked = 0;
    const done = await importPhotos(
      Array.from({ length: 200 }, (_, i) => photo(`${i}.jpg`)),
      {
        signal: stop.signal,
        look: async () => {
          looked += 1;
          if (looked === 40) stop.abort();
          return look();
        },
      },
    );
    expect(done.stopped).toBe('asked');
    expect(done.imported.length).toBeLessThan(60);
    expect(works()).toHaveLength(done.imported.length);
    expect(await folders()).toHaveLength(done.imported.length);
  });

  it('ends when the device is full, with nothing half kept', async () => {
    made.state.room = 20;
    const done = await importPhotos(
      Array.from({ length: 50 }, (_, i) => photo(`${i}.jpg`)),
      { look },
    );
    expect(done.stopped).toBe('device');
    expect(done.imported.length).toBeGreaterThan(0);
    expect(works()).toHaveLength(done.imported.length);
    const kept = (await folders()) ?? [];
    expect(kept).toHaveLength(done.imported.length);
    for (const id of kept) {
      expect(made.files.has(`works/${id}/work.json`)).toBe(true);
    }
  });
});
