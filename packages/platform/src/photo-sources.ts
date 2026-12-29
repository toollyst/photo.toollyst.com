/**
 * A photo on the device the app can find again: a file path on the desktop,
 * a file handle in a browser that has them. Only the implementation that
 * gave it out reads it; everyone else keeps it as it is.
 */
export type PhotoRef = string;

/**
 * What opening a remembered photo came to: the file as it is now, or why
 * it can't be read. `needs-permission` means the device wants the person to
 * allow it again (`request`, on a click); `missing` that it is gone, moved
 * or no longer reachable, so the person picks it again.
 */
export type FoundPhoto = File | 'missing' | 'needs-permission';

/** Which file is at a place: its size, and when it was last changed (as `File.lastModified`). */
export type PhotoStamp = { size: number; modified: number };

/**
 * Where the person's photos are, so a work can open its photo again without
 * the app ever keeping a copy of it (docs/release-plan.md §5a). Files the
 * app got in a way the device can find again (picked, dropped, opened by the
 * system) can be remembered; pasted pictures and files from a page's plain
 * file input in browsers without file handles can't, and their works ask
 * the person to pick the photo again.
 */
export interface PhotoSources {
  /**
   * The system's picker, where picking also lets the device find the files
   * again (a browser's File System Access picker). `extensions` are like
   * ".jpg". Null when the device has none: the page's file input picks then
   * (its files may still be remembered, as on the desktop). An empty list
   * when the person cancels.
   */
  pick(options: {
    extensions: string[];
    multiple: boolean;
  }): Promise<File[] | null>;
  /**
   * The photos in a folder the person picks with the system's folder picker
   * (Lightroom's Import from a folder), each found again later as a picked
   * one is: those whose names end in one of `extensions`, in the folder's
   * subfolders too when `subfolders`, in order of their paths. Null when
   * the device has no such picker: the page's folder input picks then. An
   * empty list when the person cancels. Each says where in the folder it
   * was (`webkitRelativePath`).
   */
  pickFolder(options: {
    extensions: string[];
    subfolders: boolean;
  }): Promise<File[] | null>;
  /**
   * The files of a drop, those in its folders and their subfolders too, each
   * saying where in its folder it was (`webkitRelativePath`; '' for one
   * dropped by itself). Call it in the drop event itself, before anything
   * awaits: a browser hands out the files' handles only then.
   */
  dropped(transfer: DataTransfer): Promise<File[]>;
  /**
   * Keeps what the device needs to find `file` again. Null when it can't
   * (a pasted picture, a file it has no handle or path for).
   */
  remember(file: File): Promise<PhotoRef | null>;
  /** The remembered photo as it is now on the device. */
  open(ref: PhotoRef): Promise<FoundPhoto>;
  /**
   * Whether the remembered photo is still where it was, without reading it.
   * False only when it is known to be gone: one the person has to allow
   * again may be there.
   */
  has(ref: PhotoRef): Promise<boolean>;
  /** Which file the remembered photo is now, without reading it; null when it is gone, or can't be told. */
  stamp(ref: PhotoRef): Promise<PhotoStamp | null>;
  /**
   * The person found the photo of `from` at `to`: its folder moved, or was
   * renamed. The other remembered photos that are gone and are there now
   * as they were beside it (its folder, those in it, those it is in), each
   * by its old reference with its new one, remembered. By name alone:
   * whether one is the same photo is for whoever asks to tell. Nothing
   * where the device doesn't know folders.
   */
  moved(from: PhotoRef, to: PhotoRef): Promise<Record<PhotoRef, PhotoRef>>;
  /**
   * Asks the person to let the app read the photo again (a browser's
   * prompt). Call it on a click. True when it may be read now.
   */
  request(ref: PhotoRef): Promise<boolean>;
  /** Lets the reference go; fine when it is unknown. */
  forget(ref: PhotoRef): Promise<void>;
}

/**
 * Whether a file at `path` in a picked folder (its first part the folder's
 * own name, as "trip/day 2/beach.jpg") is one `pickFolder` hands out.
 */
export function inPickedFolder(
  path: string,
  { extensions, subfolders }: { extensions: string[]; subfolders: boolean },
): boolean {
  const parts = path.split('/').filter(Boolean);
  if (!subfolders && parts.length > 2) return false;
  const name = (parts.at(-1) ?? '').toLowerCase();
  // Hidden files (a Mac's "._beach.jpg") are not photos.
  if (name.startsWith('.')) return false;
  return extensions.some((extension) => name.endsWith(extension.toLowerCase()));
}

/** Paths in the order a person reads them: "IMG_2" before "IMG_10". */
export const byPath = (a: string, b: string) =>
  a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' });

/**
 * Which folder moved where when the file at path `from` is found at `to`:
 * the two without all they end alike in. Null when it isn't the same name
 * elsewhere: then nothing says a folder moved.
 */
export function movedRoots(
  from: string,
  to: string,
): { from: string; to: string } | null {
  const was = from.split(/[\\/]/);
  const is = to.split(/[\\/]/);
  if (from === to || was.at(-1) !== is.at(-1)) return null;
  while (was.length && is.length && was.at(-1) === is.at(-1)) {
    from = from.slice(0, -((was.pop() as string).length + 1));
    to = to.slice(0, -((is.pop() as string).length + 1));
  }
  return { from, to };
}
