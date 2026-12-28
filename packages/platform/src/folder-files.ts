import { byPath } from './photo-sources';

/*
 * The files of a folder dropped on the window, and where in it each was: a
 * browser says so only of a folder picked in a page's folder input
 * (`webkitRelativePath`), so what a drop or a picker hands out is told
 * there too. Whoever sorts files by their folders reads one place.
 */

/** Says where in its folder a file was ("trip/day 2/beach.jpg"), as a folder input does. */
export function withFolderPath(file: File, path: string): File {
  Object.defineProperty(file, 'webkitRelativePath', {
    value: path,
    configurable: true,
  });
  return file;
}

/** Hidden files and folders (a Mac's "._beach.jpg", ".Trashes") are no one's photos. */
const isHidden = (name: string) => name.startsWith('.');

/** What a drop holds, as a browser lets it be read once it is over. */
export type DroppedEntries = {
  /** Whether a folder is among it. */
  hasFolder: boolean;
  /** Its files, those in its folders and theirs too, by their paths. */
  files(): Promise<File[]>;
};

const fileOf = (entry: FileSystemFileEntry) =>
  new Promise<File>((resolve, reject) => entry.file(resolve, reject));

/** What is in a folder: a reader hands out a hundred at a time. */
async function inFolder(folder: FileSystemDirectoryEntry) {
  const reader = folder.createReader();
  const found: FileSystemEntry[] = [];
  for (;;) {
    const more = await new Promise<FileSystemEntry[]>((resolve, reject) =>
      reader.readEntries(resolve, reject),
    );
    if (!more.length) return found;
    found.push(...more);
  }
}

async function filesUnder(entry: FileSystemEntry): Promise<File[]> {
  if (entry.isFile) {
    const file = await fileOf(entry as FileSystemFileEntry).catch(() => null);
    // One that can't be read is left out, the rest come.
    return file ? [withFolderPath(file, entry.fullPath.slice(1))] : [];
  }
  const inside = await inFolder(entry as FileSystemDirectoryEntry).catch(
    () => [],
  );
  const files = await Promise.all(
    inside.filter(({ name }) => !isHidden(name)).map(filesUnder),
  );
  return files.flat();
}

/**
 * The files and folders of a drop. Call it in the drop event itself: a
 * browser lets go of them after.
 */
export function droppedEntries(transfer: DataTransfer): DroppedEntries {
  const loose: File[] = [];
  const folders: FileSystemEntry[] = [];
  for (const item of transfer.items) {
    if (item.kind !== 'file') continue;
    const entry = item.webkitGetAsEntry?.();
    if (entry?.isDirectory) folders.push(entry);
    else {
      const file = item.getAsFile();
      if (file) loose.push(file);
    }
  }
  return {
    hasFolder: folders.length > 0,
    async files() {
      const inside = (await Promise.all(folders.map(filesUnder))).flat();
      inside.sort((a, b) => byPath(a.webkitRelativePath, b.webkitRelativePath));
      return [...loose, ...inside];
    },
  };
}
