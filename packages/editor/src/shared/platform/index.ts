import type {
  AgentHost,
  AppMenu,
  Clipboard,
  DocumentFiles,
  FileSaver,
  FileStore,
  ImageGenerator,
  LocalFonts,
  OpenedFiles,
  PhotoSources,
  Platform,
  Settings,
  WindowCapture,
} from '@photo/platform';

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
export const saver = (): FileSaver => get().saver;
export const clipboard = (): Clipboard => get().clipboard;
/** Documents (project files) kept where the person picks, saved there again. */
export const documents = (): DocumentFiles => get().documents;
/** Files the system asks the editor to open. */
export const opened = (): OpenedFiles => get().opened;
/** Where the person's photos are, to open a work's photo again (never a copy). */
export const photoSources = (): PhotoSources => get().photos;
/** The app's own menu bar; null where there is none (the web). */
export const appMenu = (): AppMenu | null => get().menu ?? null;

/** A picture of the app's window; null where the page can't take one (the web). */
export const windowCapture = (): WindowCapture | null =>
  get().windowCapture ?? null;

/** Outside agents over MCP; null where the distribution connects none (the web). */
export const agentHost = (): AgentHost | null => get().agents ?? null;

/** The fonts installed on the device; null where the device can't tell. */
export const localFonts = (): LocalFonts | null => get().fonts ?? null;

/** The device's picture generator; null where the app runs no native code. */
export const imageGenerator = (): ImageGenerator | null =>
  get().generator ?? null;
