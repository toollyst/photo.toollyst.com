// Files the app is asked to open: File › Open, a photo or project
// double-clicked in Finder or dropped on the Dock icon (macOS `open-file`),
// or paths given at launch (Windows, Linux). They go to the window once it listens; until
// then, and while it starts, they wait here. Files that arrive together go
// together, so the last one of them is the photo that shows.
import { existsSync, statSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { totalmem } from 'node:os';
import { basename, extname } from 'node:path';

import { OPENABLE_TYPES } from '@photo/platform';
import type { OpenedFile } from '@photo/platform-desktop';
import { app, dialog, type WebContents } from 'electron';

import { CHANNELS } from './channels';
import { fileFits } from './file-size';
import { HIDDEN } from './hidden';
import { listen } from './ipc';

/** A project file: a photo with its layers, as File › Save writes it. */
export const PROJECT_EXTENSION = '.toollyst';

/** What the editor opens (the platform's one list, RT-164), and its projects. */
const TYPES: Record<string, string> = {
  [PROJECT_EXTENSION]: 'application/vnd.toollyst.project+zip',
  ...OPENABLE_TYPES,
};

export const OPENABLE = Object.keys(TYPES).map((ext) => ext.slice(1));

/** A file of a kind the editor opens. Its size is weighed when it is read (`fileFits`). */
const isOpenable = (path: string) => {
  if (!(extname(path).toLowerCase() in TYPES)) return false;
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
};

/** Paths among command-line arguments (Windows and Linux open files this way). */
export const pathsIn = (argv: string[]) =>
  argv.filter(
    (arg) => !arg.startsWith('-') && existsSync(arg) && isOpenable(arg),
  );

export function startOpenFiles({
  showWindow,
  allowDocument,
  allowPhoto,
}: {
  showWindow: () => void;
  /** A project the person opened may be saved back where it is. */
  allowDocument: (path: string) => void;
  /** A file the person opened may be opened again from where it is. */
  allowPhoto: (path: string) => void;
}) {
  let listener: WebContents | null = null;
  let kept: OpenedFile[][] = [];
  let gathering: string[] = [];
  let timer: NodeJS.Timeout | null = null;
  // Until the app knows the window's engine can run here (gpu.ts), files
  // wait: a relaunch takes their paths along instead.
  let held = true;
  const asked: string[] = [];

  const send = (files: OpenedFile[]) => {
    if (!files.length) return;
    if (!held && listener && !listener.isDestroyed()) {
      listener.send(CHANNELS.opened.files, files);
    } else {
      kept.push(files);
    }
  };
  const sendKept = () => {
    const waiting = kept;
    kept = [];
    for (const files of waiting) send(files);
  };

  const read = async (paths: string[]) => {
    const problems: string[] = [];
    const files = await Promise.all(
      paths.filter(isOpenable).map(async (path): Promise<OpenedFile | null> => {
        try {
          const fit = fileFits(
            basename(path),
            (await stat(path)).size,
            totalmem(),
          );
          if (!fit.fits) {
            problems.push(fit.why);
            return null;
          }
          const extension = extname(path).toLowerCase();
          const project = extension === PROJECT_EXTENSION;
          if (project) allowDocument(path);
          allowPhoto(path);
          return {
            name: basename(path),
            type: TYPES[extension] ?? '',
            data: new Uint8Array(await readFile(path)),
            path,
            ...(project ? { document: true } : {}),
          };
        } catch {
          problems.push(`${basename(path)} couldn’t be read.`);
          return null;
        }
      }),
    );
    send(files.filter((file): file is OpenedFile => file !== null));
    // Never left out without a word (the hidden test app shows no dialogs).
    if (problems.length && !HIDDEN) {
      void dialog.showMessageBox({
        type: 'warning',
        message:
          problems.length > 1
            ? `${problems.length} files couldn’t be opened`
            : 'The file couldn’t be opened',
        detail: problems.join('\n'),
      });
    }
  };

  /** Asks to open `paths`; ones that arrive within a moment go together. */
  const open = (paths: string[]) => {
    if (!paths.length) return;
    if (held) asked.push(...paths);
    gathering.push(...paths);
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      const batch = gathering;
      gathering = [];
      timer = null;
      if (app.isReady()) showWindow();
      void read(batch);
    }, 150);
  };

  listen(CHANNELS.opened.listening, (event) => {
    listener = event.sender;
    event.sender.once('destroyed', () => {
      if (listener === event.sender) listener = null;
    });
    sendKept();
  });

  // macOS: Finder and the Dock, also before the app is ready.
  app.on('open-file', (event, path) => {
    event.preventDefault();
    open([path]);
  });

  return {
    open,
    /** The files asked to open while held: what a relaunch takes along. */
    waiting: () => (held ? [...new Set(asked)] : []),
    /** The window may have its files now. */
    release() {
      held = false;
      sendKept();
    },
    /** File › Open: the system's file dialog. */
    async choose() {
      const { canceled, filePaths } = await dialog.showOpenDialog({
        title: 'Open photos',
        properties: ['openFile', 'multiSelections'],
        filters: [
          { name: 'Photos and files the editor opens', extensions: OPENABLE },
        ],
      });
      if (!canceled) open(filePaths);
    },
  };
}
