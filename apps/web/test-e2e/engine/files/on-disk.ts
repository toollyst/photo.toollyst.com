import type { Page } from '@playwright/test';

import { expect, type TestFile, ui } from '../../fixtures';

/*
 * A photo that is a file of the person's, which the browser finds again
 * when its work opens (a file handle, as Chromium's picker gives), and what
 * the app itself keeps of the work. With `diskProfile`: the file is as real
 * as the browser's own storage.
 */

/** Puts `file` where the picker finds it, over one of its name: saved anew. */
export const putOnDisk = (page: Page, file: TestFile) =>
  page.evaluate(
    async ({ name, data }) => {
      const root = await navigator.storage.getDirectory();
      const mine = await root.getDirectoryHandle('mine', { create: true });
      const handle = await mine.getFileHandle(name, { create: true });
      const writable = await handle.createWritable();
      await writable.write(Uint8Array.from(atob(data), (c) => c.charCodeAt(0)));
      await writable.close();
      Object.assign(window, { showOpenFilePicker: async () => [handle] });
    },
    { name: file.name, data: file.buffer.toString('base64') },
  );

/** Puts `file` where the picker finds it, and opens it with that; its photo's id. */
export async function openFromDisk(page: Page, file: TestFile) {
  await putOnDisk(page, file);
  await ui(page).openPhoto.click();
  await expect(page).toHaveURL(/\/works\//);
  return page.evaluate(() => location.pathname.split('/').at(-1) as string);
}

/** The files the app keeps of a work: their sizes, by path in its folder. */
export const keptOf = (page: Page, photoId: string) =>
  page.evaluate(async (id) => {
    type Folder = FileSystemDirectoryHandle & {
      entries(): AsyncIterable<[string, FileSystemHandle]>;
    };
    const found: Record<string, number> = {};
    const into = async (folder: Folder, path: string) => {
      for await (const [name, entry] of folder.entries()) {
        if (entry.kind === 'directory') {
          await into(entry as Folder, `${path}${name}/`);
        } else {
          // Gone since it was listed (put in another's place): it isn't kept.
          const file = await (entry as FileSystemFileHandle)
            .getFile()
            .catch(() => null);
          if (file) found[`${path}${name}`] = file.size;
        }
      }
    };
    const root = await navigator.storage.getDirectory();
    const works = await root.getDirectoryHandle('works');
    await into((await works.getDirectoryHandle(id)) as Folder, '');
    return found;
  }, photoId);

/** One of those files' text; empty when it isn't there. */
export const keptText = (page: Page, photoId: string, name: string) =>
  page.evaluate(
    async ([id, name]) => {
      const root = await navigator.storage.getDirectory();
      for (;;) {
        let file: File;
        try {
          const works = await root.getDirectoryHandle('works');
          const folder = await works.getDirectoryHandle(id);
          file = await (await folder.getFileHandle(name)).getFile();
        } catch {
          return '';
        }
        // Written anew since it was taken, it can't be read: the new one is.
        const text = await file.text().catch(() => null);
        if (text !== null) return text;
      }
    },
    [photoId, name],
  );
