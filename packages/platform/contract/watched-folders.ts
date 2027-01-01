import { describe, expect, it } from 'vitest';

import type { PhotoSources, SaveFolder, WatchedFolders } from '../src';

/** An implementation, its person picking a new folder each time, and a hand that puts files in one. */
export type WatchedFoldersUnderTest = {
  watched: WatchedFolders;
  /** Where its photos are found again. */
  photos: PhotoSources;
  /** Puts a whole file in a folder, or another in its place. */
  put(folder: SaveFolder, path: string, data: Uint8Array): Promise<void>;
  take(folder: SaveFolder, path: string): Promise<void>;
  /** The folder is no longer there (a disk taken out). */
  gone(folder: SaveFolder): Promise<void>;
  cancel(): void;
  /** The app opened again: another of it, on the same device. */
  reopened(): WatchedFolders;
};

const IMAGES = { extensions: ['.jpg', '.png'], subfolders: true };
const bytes = (text: string) => new TextEncoder().encode(text);

export function watchedFoldersContract(
  name: string,
  make: () => WatchedFoldersUnderTest | Promise<WatchedFoldersUnderTest>,
) {
  describe(`${name}: WatchedFolders`, () => {
    const picked = async () => {
      const all = await make();
      const folder = await all.watched.pick();
      if (!folder) throw new Error('nothing picked');
      return { ...all, folder };
    };

    it('lists the photos in a folder, and those in its folders when asked', async () => {
      const { watched, folder, put } = await picked();
      expect(await watched.files(folder.id, IMAGES)).toEqual([]);
      await put(folder, 'IMG_10.JPG', bytes('ten of it'));
      await put(folder, 'IMG_2.jpg', bytes('two'));
      await put(folder, 'day 2/a.png', bytes('a'));
      await put(folder, 'notes.txt', bytes('no photo'));
      await put(folder, '._IMG_2.jpg', bytes('not one either'));
      const all = await watched.files(folder.id, IMAGES);
      expect(all?.map(({ path, size }) => [path, size]).sort()).toEqual([
        ['IMG_10.JPG', 9],
        ['IMG_2.jpg', 3],
        ['day 2/a.png', 1],
      ]);
      const top = await watched.files(folder.id, {
        ...IMAGES,
        subfolders: false,
      });
      expect(top?.map(({ path }) => path).sort()).toEqual([
        'IMG_10.JPG',
        'IMG_2.jpg',
      ]);
    });

    it('opens one, and finds it again as a picked one is', async () => {
      const { watched, photos, folder, put } = await picked();
      await put(folder, 'day 2/beach.jpg', bytes('a beach'));
      const file = await watched.open(folder.id, 'day 2/beach.jpg');
      expect(file?.name).toBe('beach.jpg');
      expect(await file?.text()).toBe('a beach');
      const ref = file && (await photos.remember(file));
      if (!ref) throw new Error('not remembered');
      const again = await photos.open(ref);
      if (!(again instanceof File)) throw new Error('not found');
      expect(await again.text()).toBe('a beach');
    });

    it('is null for one that is gone, outside the folder, or not all there yet', async () => {
      const { watched, folder, put } = await picked();
      const half = new Uint8Array(4096);
      half.set(bytes('only its beginning'));
      await put(folder, 'half.jpg', half);
      expect(await watched.open(folder.id, 'half.jpg')).toBeNull();
      expect(await watched.open(folder.id, 'none.jpg')).toBeNull();
      expect(await watched.open(folder.id, '../half.jpg')).toBeNull();
      expect(await watched.open('another', 'half.jpg')).toBeNull();
    });

    it('says when something comes, until it is stopped', async () => {
      const { watched, folder, put, take } = await picked();
      let heard = 0;
      const stop = watched.watch(folder.id, () => {
        heard++;
      });
      // A watch takes a moment to begin.
      await new Promise((resolve) => setTimeout(resolve, 300));
      await put(folder, 'a.jpg', bytes('a'));
      await expect.poll(() => heard, { timeout: 4000 }).toBeGreaterThan(0);
      stop();
      await new Promise((resolve) => setTimeout(resolve, 100));
      heard = 0;
      await take(folder, 'a.jpg');
      await new Promise((resolve) => setTimeout(resolve, 300));
      expect(heard).toBe(0);
    });

    it('is there after the app was closed, and says when it is not', async () => {
      const { folder, put, gone, reopened } = await picked();
      await put(folder, 'a.jpg', bytes('a'));
      const later = reopened();
      expect(await later.state(folder.id)).toBe('here');
      expect(await later.files(folder.id, IMAGES)).toHaveLength(1);
      expect(await later.state('another')).toBe('missing');
      expect(await later.files('another', IMAGES)).toBeNull();
      await gone(folder);
      expect(await later.state(folder.id)).toBe('missing');
      expect(await later.files(folder.id, IMAGES)).toBeNull();
      await later.forget(folder.id);
      expect(await reopened().state(folder.id)).toBe('missing');
    });

    it('is null when the person cancels', async () => {
      const { watched, cancel } = await make();
      cancel();
      expect(await watched.pick()).toBeNull();
    });
  });
}
