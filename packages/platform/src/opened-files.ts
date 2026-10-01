/**
 * Files the system asks the app to open: the desktop app's File menu, a
 * photo double-clicked in Finder or dropped on the app's icon; on the web,
 * the installed app's file handler. Files that arrive before anyone
 * listens are kept for the first listener, since the system often hands
 * them over while the app is still starting.
 */
export interface OpenedFiles {
  /** Calls `listener` with each batch of files. Returns how to stop. */
  listen(listener: (files: File[]) => void): () => void;
}

/**
 * The part every implementation shares: batches go to the listeners, and
 * wait for the first one when none listens yet. The implementation calls
 * `deliver` when the system hands files over.
 */
export function openedFilesQueue(): {
  opened: OpenedFiles;
  deliver(files: File[]): void;
} {
  const listeners = new Set<(files: File[]) => void>();
  let waiting: File[][] = [];
  return {
    opened: {
      listen(listener) {
        listeners.add(listener);
        const early = waiting;
        waiting = [];
        for (const files of early) listener(files);
        return () => {
          listeners.delete(listener);
        };
      },
    },
    deliver(files) {
      if (!files.length) return;
      if (!listeners.size) {
        waiting.push(files);
        return;
      }
      for (const listener of listeners) listener(files);
    },
  };
}
