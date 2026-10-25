// Files the app is asked to open: File › Open, a photo or project
// double-clicked in Finder or dropped on the Dock icon (macOS `open-file`),
// or paths given at launch (Windows, Linux). They go to the window once it listens; until
// then, and while it starts, they wait here. Files that arrive together go
// together, so the last one of them is the photo that shows.
import { existsSync, statSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { totalmem } from 'node:os';
import { basename, extname } from 'node:path';

import type { OpenedFile } from '@photo/platform-desktop';
import { app, dialog, type WebContents } from 'electron';

import { CHANNELS } from './channels';
import { fileFits } from './file-size';
import { HIDDEN } from './hidden';
import { listen } from './ipc';

/** A project file: a photo with its layers, as File › Save writes it. */
export const PROJECT_EXTENSION = '.toollyst';

/** What the editor opens: photos (camera RAW too), projects, SVG drawings, Photoshop files, PDFs and Illustrator files (as layers) and .cube color looks. */
const TYPES: Record<string, string> = {
  [PROJECT_EXTENSION]: 'application/vnd.toollyst.project+zip',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.avif': 'image/avif',
  '.heic': 'image/heic',
  '.heif': 'image/heif',
  '.tif': 'image/tiff',
  '.tiff': 'image/tiff',
  '.exr': 'image/x-exr',
  '.3fr': 'image/x-raw',
  '.arw': 'image/x-raw',
  '.cr2': 'image/x-raw',
  '.cr3': 'image/x-raw',
  '.crw': 'image/x-raw',
  '.dcr': 'image/x-raw',
  '.dng': 'image/x-adobe-dng',
  '.erf': 'image/x-raw',
  '.fff': 'image/x-raw',
  '.iiq': 'image/x-raw',
  '.kdc': 'image/x-raw',
  '.mef': 'image/x-raw',
  '.mos': 'image/x-raw',
  '.mrw': 'image/x-raw',
  '.nef': 'image/x-raw',
  '.nrw': 'image/x-raw',
  '.orf': 'image/x-raw',
  '.pef': 'image/x-raw',
  '.raf': 'image/x-raw',
  '.raw': 'image/x-raw',
  '.rw2': 'image/x-raw',
  '.rwl': 'image/x-raw',
  '.sr2': 'image/x-raw',
  '.srf': 'image/x-raw',
  '.srw': 'image/x-raw',
  '.x3f': 'image/x-raw',
  '.svg': 'image/svg+xml',
  '.psd': 'image/vnd.adobe.photoshop',
  '.psb': 'image/vnd.adobe.photoshop',
  '.pdf': 'application/pdf',
  '.ai': 'application/illustrator',
  '.cube': '',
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

  const send = (files: OpenedFile[]) => {
    if (!files.length) return;
    if (listener && !listener.isDestroyed()) {
      listener.send(CHANNELS.opened.files, files);
    } else {
      kept.push(files);
    }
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
    const waiting = kept;
    kept = [];
    for (const files of waiting) send(files);
  });

  // macOS: Finder and the Dock, also before the app is ready.
  app.on('open-file', (event, path) => {
    event.preventDefault();
    open([path]);
  });

  return {
    open,
    /** File › Open: the system's file dialog. */
    async choose() {
      const { canceled, filePaths } = await dialog.showOpenDialog({
        title: 'Open photos',
        properties: ['openFile', 'multiSelections'],
        filters: [
          { name: 'Photos, drawings and color looks', extensions: OPENABLE },
        ],
      });
      if (!canceled) open(filePaths);
    },
  };
}
