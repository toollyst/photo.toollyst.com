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
   * The files of a drop. Call it in the drop event itself, before anything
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
   * Asks the person to let the app read the photo again (a browser's
   * prompt). Call it on a click. True when it may be read now.
   */
  request(ref: PhotoRef): Promise<boolean>;
  /** Lets the reference go; fine when it is unknown. */
  forget(ref: PhotoRef): Promise<void>;
}
