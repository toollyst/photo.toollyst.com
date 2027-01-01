// The folders the window watches for photos that come there: listed, read
// and told of by main, which keeps them (`createFolderWatcher`).
import type { createFolderWatcher } from '@photo/platform-desktop/main';
import type { WebContents } from 'electron';

import { CHANNELS } from './channels';
import { handle, listen } from './ipc';

export function handleWatched(watched: ReturnType<typeof createFolderWatcher>) {
  /** Each window's watches, by their folder: they end with the page that asked. */
  const watches = new WeakMap<WebContents, Map<string, () => void>>();
  const watchesOf = (sender: WebContents) => {
    const known = watches.get(sender);
    if (known) return known;
    const mine = new Map<string, () => void>();
    watches.set(sender, mine);
    const end = () => {
      for (const stop of mine.values()) stop();
      mine.clear();
    };
    sender.once('destroyed', end);
    sender.on('did-start-navigation', ({ isMainFrame, isSameDocument }) => {
      // Loaded again, not a photo's address put in its place: the new page asks anew.
      if (isMainFrame && !isSameDocument) end();
    });
    return mine;
  };

  handle(CHANNELS.watched.pick, () => watched.pick());
  handle(CHANNELS.watched.has, (_, folder: string) =>
    watched.has(String(folder)),
  );
  handle(
    CHANNELS.watched.files,
    (
      _,
      folder: string,
      options: { extensions: string[]; subfolders: boolean },
    ) =>
      watched.files(String(folder), {
        extensions: options.extensions.map(String),
        subfolders: !!options.subfolders,
      }),
  );
  handle(CHANNELS.watched.ready, (_, folder: string, path: string) =>
    watched.ready(String(folder), String(path)),
  );
  handle(CHANNELS.watched.forget, (_, folder: string) =>
    watched.forget(String(folder)),
  );
  listen(CHANNELS.watched.watch, ({ sender }, folder: string) => {
    const mine = watchesOf(sender);
    mine.get(folder)?.();
    mine.set(
      folder,
      watched.watch(String(folder), () => {
        if (!sender.isDestroyed()) {
          sender.send(CHANNELS.watched.changed, folder);
        }
      }),
    );
  });
  listen(CHANNELS.watched.unwatch, ({ sender }, folder: string) => {
    const mine = watchesOf(sender);
    mine.get(folder)?.();
    mine.delete(folder);
  });
}
