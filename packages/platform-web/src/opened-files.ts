import { type OpenedFiles, openedFilesQueue } from '@photo/platform';

/** What Chromium gives an installed web app opened with files (File Handling). */
type LaunchParams = { files: readonly FileSystemFileHandle[] };
type LaunchQueue = {
  setConsumer(consumer: (params: LaunchParams) => void): void;
};

/**
 * Photos the system opens with the installed web app (the manifest's
 * `file_handlers`: "Open with" in the OS). Browsers without it never call.
 * `hold` gets each file with its handle, so its photo can be found again.
 */
export function createWebOpenedFiles(
  hold?: (file: File, handle: FileSystemFileHandle) => void,
): OpenedFiles {
  const { opened, deliver } = openedFilesQueue();
  let started = false;
  return {
    listen(listener) {
      if (!started && typeof window !== 'undefined') {
        started = true;
        const queue = (window as { launchQueue?: LaunchQueue }).launchQueue;
        queue?.setConsumer((params) => {
          void Promise.all(
            params.files.map(async (handle) => {
              const file = await handle.getFile();
              hold?.(file, handle);
              return file;
            }),
          ).then(deliver);
        });
      }
      return opened.listen(listener);
    },
  };
}
