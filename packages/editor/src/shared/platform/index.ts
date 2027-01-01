// Its own entry: the site's pages register the platform too, and the doc's
// root brings the engine with it (RT-51).
import { fittedFileName } from '@photo/doc/file-name';
import type {
  AgentHost,
  AppMenu,
  Clipboard,
  DocumentFiles,
  FileSaver,
  FileStore,
  LocalFonts,
  Machine,
  OpenedFiles,
  PhotoSources,
  Platform,
  Printer,
  SaveFolders,
  Settings,
  Sidecars,
  WatchedFolders,
  WindowCapture,
  WindowClosing,
} from '@photo/platform';

export type { AppMenuItem, AppMenuSection } from '@photo/platform';

// The platform: settings, files, saving and the clipboard, as the
// distribution provides them (web: the browser; desktop: Electron), and the
// outside agents where the distribution connects them (desktop only). The
// editor never calls localStorage, OPFS, downloads or the clipboard itself.

let platform: Platform | null = null;

export function registerPlatform(next: Platform) {
  platform = next;
}

function get(): Platform {
  if (!platform) throw new Error('No platform was registered.');
  return platform;
}

export const settings = (): Settings => get().settings;
export const files = (): FileStore => get().files;
/** Saving and sharing, each file's name fitting every system (RT-163). */
export const saver = (): FileSaver => {
  const saving = get().saver;
  return {
    save: (data, fileName) => saving.save(data, fittedFileName(fileName)),
    canShare: (files) => saving.canShare(files.map(fitted)),
    share: (files) => saving.share(files.map(fitted)),
  };
};

/** Folders the person picks for an export; undefined where the device can't write in one. */
export const saveFolders = (): SaveFolders | undefined => get().folders;

/** Folders the app looks in for photos that come there; undefined where the device can't list one again. */
export const watchedFolders = (): WatchedFolders | undefined => get().watched;

/** The `.xmp` beside each photo; undefined where nothing can be written there (the web). */
export const sidecars = (): Sidecars | undefined => get().sidecars;

/** The system's print dialog; undefined where the page can't be printed. */
export const printer = (): Printer | undefined => get().printer;

/** The file, renamed to fit when its name is too long. */
function fitted(file: File): File {
  const name = fittedFileName(file.name);
  return name === file.name
    ? file
    : new File([file], name, {
        type: file.type,
        lastModified: file.lastModified,
      });
}
export const clipboard = (): Clipboard => get().clipboard;
/** Documents (project files) kept where the person picks, saved there again. */
export const documents = (): DocumentFiles => {
  const kept = get().documents;
  return {
    saveAs: (data, fileName) => kept.saveAs(data, fittedFileName(fileName)),
    save: (place, data) => kept.save(place, data),
    placeOf: (file) => kept.placeOf(file),
    isAt: (place, ref) => kept.isAt(place, ref),
  };
};
/** Files the system asks the editor to open. */
export const opened = (): OpenedFiles => get().opened;
/** Where the person's photos are, to open a work's photo again (never a copy). */
export const photoSources = (): PhotoSources => get().photos;
/** The app's own menu bar; null where there is none (the web). */
export const appMenu = (): AppMenu | null => get().menu ?? null;

/** A picture of the app's window; null where the page can't take one (the web). */
export const windowCapture = (): WindowCapture | null =>
  get().windowCapture ?? null;

/** Who the app asks before its window closes; null where the page can't (the web). */
export const windowClosing = (): WindowClosing | null => get().closing ?? null;

/** Outside agents over MCP; null where the distribution connects none (the web). */
export const agentHost = (): AgentHost | null => get().agents ?? null;

/** The device's memory and free disk (`roomOnDisk` of it is what may be filled), and the engine's scratch folder. */
export const machine = (): Machine => get().machine;

/** The fonts installed on the device; null where the device can't tell. */
export const localFonts = (): LocalFonts | null => get().fonts ?? null;
