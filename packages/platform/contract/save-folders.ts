import { describe, expect, it } from 'vitest';

import type { SaveFolder, SaveFolders } from '../src';

/** An implementation, its person picking a new folder each time, and a way to read what is on the device. */
export type SaveFoldersUnderTest = {
  folders: SaveFolders;
  /** What is at a path of a folder now; null when nothing is. */
  read(folder: SaveFolder, path: string): Promise<string | null>;
  /** The person cancels the next time they are asked. */
  cancel(): void;
  /** The app opened again: another of it, on the same device. */
  reopened(): SaveFolders;
  /** The device refuses the next write, part of it done. */
  fail(): void;
};

export function saveFoldersContract(
  name: string,
  make: () => SaveFoldersUnderTest | Promise<SaveFoldersUnderTest>,
) {
  describe(`${name}: SaveFolders`, () => {
    it('writes where the person picks, folders in it made', async () => {
      const { folders, read } = await make();
      const picked = await folders.pick();
      if (!picked) throw new Error('nothing picked');
      expect(picked.name).not.toBe('');
      await folders.write(picked, 'beach.jpg', new Blob(['beach']));
      await folders.write(picked, 'For the web/beach.jpg', new Blob(['web']));
      expect(await read(picked, 'beach.jpg')).toBe('beach');
      expect(await read(picked, 'For the web/beach.jpg')).toBe('web');
      expect(await folders.names(picked)).toEqual(['beach.jpg']);
      expect(await folders.names(picked, 'For the web')).toEqual(['beach.jpg']);
      expect(await folders.names(picked, 'None')).toEqual([]);
    });

    it('takes the place of a file with the name', async () => {
      const { folders, read } = await make();
      const picked = await folders.pick();
      if (!picked) throw new Error('nothing picked');
      await folders.write(picked, 'a.jpg', new Blob(['a longer one']));
      await folders.write(picked, 'a.jpg', new Blob(['b']));
      expect(await read(picked, 'a.jpg')).toBe('b');
    });

    it('a write that fails leaves the file there was, and none by a new name', async () => {
      const { folders, read, fail } = await make();
      const picked = await folders.pick();
      if (!picked) throw new Error('nothing picked');
      await folders.write(picked, 'a.jpg', new Blob(['a']));
      for (const path of ['a.jpg', 'new.jpg']) {
        fail();
        await expect(
          folders.write(picked, path, new Blob(['half of it'])),
          // Each way its fake fails is a full disk: said, however the system does.
        ).rejects.toMatchObject({ name: 'NotSaved', why: 'full' });
      }
      expect(await read(picked, 'a.jpg')).toBe('a');
      expect(await folders.names(picked)).toEqual(['a.jpg']);
    });

    it('is there again after the app was closed, and only one that was picked', async () => {
      const { folders, read, reopened } = await make();
      const picked = await folders.pick();
      if (!picked) throw new Error('nothing picked');
      const later = reopened();
      const again = await later.again(picked.id);
      expect(again).toEqual(picked);
      await later.write(picked, 'a.jpg', new Blob(['a']));
      expect(await read(picked, 'a.jpg')).toBe('a');
      expect(await later.again('another')).toBeNull();
    });

    it('writes in a folder of a folder, both made', async () => {
      const { folders, read } = await make();
      const picked = await folders.pick();
      if (!picked) throw new Error('nothing picked');
      await folders.write(picked, 'a/b/c.jpg', new Blob(['c']));
      expect(await read(picked, 'a/b/c.jpg')).toBe('c');
      expect(await folders.names(picked, 'a/b')).toEqual(['c.jpg']);
      expect(await folders.names(picked, 'a')).toEqual([]);
    });

    it('tells which file is there, another once it was changed', async () => {
      const { folders } = await make();
      const picked = await folders.pick();
      if (!picked) throw new Error('nothing picked');
      expect(await folders.stamp(picked, 'a/b.jpg')).toBeNull();
      await folders.write(picked, 'a/b.jpg', new Blob(['one']));
      const first = await folders.stamp(picked, 'a/b.jpg');
      expect(first).toMatchObject({ size: 3 });
      expect(await folders.stamp(picked, 'a/b.jpg')).toEqual(first);
      await new Promise((resolve) => setTimeout(resolve, 20));
      await folders.write(picked, 'a/b.jpg', new Blob(['two']));
      expect(await folders.stamp(picked, 'a/b.jpg')).not.toEqual(first);
      await expect(folders.stamp(picked, '../out.jpg')).rejects.toThrow();
    });

    it('goes nowhere but in the folder', async () => {
      const { folders } = await make();
      const picked = await folders.pick();
      if (!picked) throw new Error('nothing picked');
      for (const path of [
        '../out.jpg',
        '/out.jpg',
        'a/../../b.jpg',
        'a/b/c/d.jpg',
        '..',
        '',
      ]) {
        await expect(
          folders.write(picked, path, new Blob(['x'])),
        ).rejects.toThrow();
      }
      await expect(
        folders.write({ id: 'another', name: 'x' }, 'a.jpg', new Blob(['x'])),
      ).rejects.toThrow();
    });

    it('is null when the person cancels', async () => {
      const { folders, cancel } = await make();
      cancel();
      expect(await folders.pick()).toBeNull();
    });
  });
}
