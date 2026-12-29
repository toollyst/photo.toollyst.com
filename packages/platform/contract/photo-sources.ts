import { describe, expect, it } from 'vitest';

import type { PhotoSources } from '../src';

/** An implementation, with a stand-in for the photos on the device. */
export type PhotoSourcesUnderTest = {
  sources: PhotoSources;
  /**
   * A photo on the device, as the app got it in a way it can find again
   * (picked, dropped, or opened by the system).
   */
  opened(name: string, data: Uint8Array): Promise<File>;
  /** The photo changes on the device (another app saved over it). */
  change(file: File, data: Uint8Array): Promise<void>;
  /** The photo goes (deleted, moved, its disk unplugged). */
  remove(file: File): Promise<void>;
  /**
   * The device stops letting the app read the photo until the person
   * allows it again (a browser after a reload). Missing where it never
   * does (the desktop app).
   */
  revoke?(file: File): Promise<void>;
  /**
   * The folder the device's folder picker hands out next: its files by
   * their paths in it ("trip/day 1/beach.jpg" is in a subfolder). Missing
   * where the device has no folder picker (`pickFolder` is null).
   */
  nextFolder?(files: { path: string; data: Uint8Array }[]): void;
  /**
   * Files the app got from one folder, by their paths in it; `move` puts
   * the folder elsewhere and hands out the first of them again, as the
   * person picks it there. Missing where the app doesn't know folders.
   */
  folder?(
    files: { path: string; data: Uint8Array }[],
  ): Promise<{ files: File[]; move(): Promise<File> }>;
};

const bytes = (...values: number[]) => new Uint8Array(values);

const read = async (found: unknown) =>
  found instanceof Blob
    ? [...new Uint8Array(await found.arrayBuffer())]
    : found;

export function photoSourcesContract(
  name: string,
  make: () => PhotoSourcesUnderTest | Promise<PhotoSourcesUnderTest>,
) {
  describe(`${name}: PhotoSources`, () => {
    it('finds a remembered photo again, as it is', async () => {
      const { sources, opened } = await make();
      const file = await opened('beach.jpg', bytes(1, 2, 3));
      const ref = await sources.remember(file);
      expect(ref).not.toBeNull();
      if (!ref) return;
      const found = await sources.open(ref);
      expect(await read(found)).toEqual([1, 2, 3]);
      expect((found as File).name).toBe('beach.jpg');
    });

    it('remembers nothing it could not find again (a pasted picture)', async () => {
      const { sources } = await make();
      const pasted = new File([bytes(9)], 'image.png', { type: 'image/png' });
      expect(await sources.remember(pasted)).toBeNull();
    });

    it('reads the photo as it is now when it changed', async () => {
      const { sources, opened, change } = await make();
      const file = await opened('beach.jpg', bytes(1, 2, 3));
      const ref = await sources.remember(file);
      if (!ref) throw new Error('Not remembered.');
      await change(file, bytes(4, 5, 6, 7));
      const found = await sources.open(ref);
      expect(await read(found)).toEqual([4, 5, 6, 7]);
      expect((found as File).size).toBe(4);
    });

    it('says when the photo is gone', async () => {
      const { sources, opened, remove } = await make();
      const file = await opened('beach.jpg', bytes(1));
      const ref = await sources.remember(file);
      if (!ref) throw new Error('Not remembered.');
      await remove(file);
      expect(await sources.open(ref)).toBe('missing');
    });

    it('tells whether the photo is still there, without reading it', async () => {
      const { sources, opened, remove, revoke } = await make();
      const file = await opened('beach.jpg', bytes(1));
      const ref = await sources.remember(file);
      if (!ref) throw new Error('Not remembered.');
      expect(await sources.has(ref)).toBe(true);
      // One the person has to allow again is not known to be gone.
      await revoke?.(file);
      expect(await sources.has(ref)).toBe(true);
      await sources.request(ref);
      await remove(file);
      expect(await sources.has(ref)).toBe(false);
      expect(await sources.has('never-given')).toBe(false);
    });

    it('tells which file it is, without reading it', async () => {
      const { sources, opened, change, remove } = await make();
      const file = await opened('beach.jpg', bytes(1, 2, 3));
      const ref = await sources.remember(file);
      if (!ref) throw new Error('Not remembered.');
      const now = (await sources.open(ref)) as File;
      const { size, lastModified: modified } = now;
      expect(await sources.stamp(ref)).toEqual({ size, modified });
      await change(file, bytes(1));
      expect((await sources.stamp(ref))?.size).toBe(1);
      await remove(file);
      expect(await sources.stamp(ref)).toBeNull();
    });

    it('finds the rest of a folder that moved by one of its photos', async () => {
      const { sources, opened, folder } = await make();
      const other = await sources.remember(await opened('a.jpg', bytes(9)));
      if (!other) throw new Error('Not remembered.');
      if (!folder) {
        expect(await sources.moved(other, other)).toEqual({});
        return;
      }
      const trip = await folder([
        { path: 'trip/a.jpg', data: bytes(1) },
        { path: 'trip/b.jpg', data: bytes(2) },
        { path: 'trip/day 2/c.jpg', data: bytes(3) },
      ]);
      const refs: string[] = [];
      for (const file of trip.files) {
        refs.push((await sources.remember(file)) ?? '');
      }
      const [a, b, c] = refs;
      const again = await sources.remember(await trip.move());
      if (!again) throw new Error('Not remembered.');
      const moved = await sources.moved(a, again);
      expect(Object.keys(moved).sort()).toEqual([b, c].sort());
      expect(await read(await sources.open(moved[b]))).toEqual([2]);
      expect(await read(await sources.open(moved[c]))).toEqual([3]);
      expect(await sources.open(b)).toBe('missing');
      // One still where it was says nothing of a folder that moved.
      expect(await sources.moved(other, again)).toEqual({});
    });

    it('forgets', async () => {
      const { sources, opened } = await make();
      const file = await opened('beach.jpg', bytes(1));
      const ref = await sources.remember(file);
      if (!ref) throw new Error('Not remembered.');
      await sources.forget(ref);
      expect(await sources.open(ref)).toBe('missing');
      expect(await sources.has(ref)).toBe(false);
      await sources.forget(ref);
    });

    it('knows nothing of a reference it never gave out', async () => {
      const { sources } = await make();
      expect(await sources.open('never-given')).toBe('missing');
    });

    it('picks the photos of a folder, its subfolders when asked, each found again', async () => {
      const { sources, nextFolder } = await make();
      const folder = [
        { path: 'trip/c.jpg', data: bytes(3) },
        { path: 'trip/notes.txt', data: bytes(0) },
        { path: 'trip/a.JPG', data: bytes(1) },
        { path: 'trip/day 2/b.jpg', data: bytes(2) },
      ];
      const options = { extensions: ['.jpg'], subfolders: false };
      if (!nextFolder) {
        expect(await sources.pickFolder(options)).toBeNull();
        return;
      }
      nextFolder(folder);
      const top = await sources.pickFolder(options);
      expect(top?.map((file) => file.name)).toEqual(['a.JPG', 'c.jpg']);
      nextFolder(folder);
      const all = await sources.pickFolder({ ...options, subfolders: true });
      expect(all?.map((file) => file.name)).toEqual([
        'a.JPG',
        'c.jpg',
        'b.jpg',
      ]);
      const ref = await sources.remember((all ?? [])[2]);
      if (!ref) throw new Error('Not remembered.');
      expect(await read(await sources.open(ref))).toEqual([2]);
    });

    it('asks the person before reading again where the device wants it', async () => {
      const { sources, opened, revoke } = await make();
      const file = await opened('beach.jpg', bytes(1, 2));
      const ref = await sources.remember(file);
      if (!ref) throw new Error('Not remembered.');
      if (!revoke) {
        // Never asks: always readable, and asking is a yes.
        expect(await sources.request(ref)).toBe(true);
        return;
      }
      await revoke(file);
      expect(await sources.open(ref)).toBe('needs-permission');
      expect(await sources.request(ref)).toBe(true);
      expect(await read(await sources.open(ref))).toEqual([1, 2]);
    });
  });
}
