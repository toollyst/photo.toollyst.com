// Before the app closes its window or quits, it asks the window (RT-170):
// the editor writes what waits to be kept and, when closing would still
// lose something (Recent off, a proposal, an export that runs …), asks the
// person in its leave dialog, as a browser's "Leave site?" does on the web.
import type { Closing } from '@photo/platform';
import { app, type BrowserWindow } from 'electron';

import { CHANNELS } from './channels';
import { HIDDEN } from './hidden';
import { listen } from './ipc';

/** A window that hasn't heard by then is stuck: it goes without an answer. */
const HEARD_WITHIN_MS = 10_000;

/** Answers that take this long are the person's: the window comes up. */
const ASKING_AFTER_MS = 300;

type Waiting = { heard: () => void; answer: (close: boolean) => void };

/**
 * Asks the window before it closes and before the app quits; `window` is
 * the app's window now. Call `watch` on each window made.
 */
export function startClosing(window: () => BrowserWindow | null) {
  const waiting = new Map<number, Waiting>();
  listen(CHANNELS.closing.heard, (_, id: unknown) =>
    waiting.get(Number(id))?.heard(),
  );
  listen(CHANNELS.closing.answer, (_, id: unknown, close: unknown) =>
    waiting.get(Number(id))?.answer(close !== false),
  );

  let next = 0;
  let asking: Promise<boolean> | null = null;
  let quitting = false;
  const mayGo = new WeakSet<BrowserWindow>();

  /** Whether the window may go: what the editor says, once at a time. */
  function ask(win: BrowserWindow, closing: Closing) {
    if (asking) return asking;
    const id = ++next;
    asking = new Promise<boolean>((resolve) => {
      let up: NodeJS.Timeout | undefined;
      const done = (close: boolean) => {
        clearTimeout(late);
        clearTimeout(up);
        waiting.delete(id);
        asking = null;
        resolve(close);
      };
      const late = setTimeout(() => done(true), HEARD_WITHIN_MS);
      waiting.set(id, {
        heard: () => {
          clearTimeout(late);
          up = setTimeout(() => {
            if (!HIDDEN && !win.isDestroyed()) win.show();
          }, ASKING_AFTER_MS);
        },
        answer: done,
      });
      if (win.webContents.isCrashed()) done(true);
      else win.webContents.send(CHANNELS.closing.ask, id, closing);
    });
    return asking;
  }

  app.on('before-quit', (event) => {
    const win = window();
    if (!win || win.isDestroyed() || mayGo.has(win)) return;
    event.preventDefault();
    quitting = true;
    void ask(win, 'quit').then((close) => {
      quitting = false;
      if (!close) return;
      mayGo.add(win);
      app.quit();
    });
  });

  return {
    /**
     * Before the app starts again (onto the GPU's software adapter,
     * gpu.ts): whether it may, asked as quitting is. True with no window.
     */
    async restart(): Promise<boolean> {
      const win = window();
      if (!win || win.isDestroyed()) return true;
      const go = await ask(win, 'restart');
      if (go) mayGo.add(win);
      return go;
    },
    watch(win: BrowserWindow) {
      win.on('close', (event) => {
        if (mayGo.has(win)) return;
        event.preventDefault();
        if (quitting) return;
        void ask(win, 'close').then((close) => {
          if (!close || win.isDestroyed()) return;
          mayGo.add(win);
          win.close();
        });
      });
    },
  };
}
