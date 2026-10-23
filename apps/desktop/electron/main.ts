// The desktop app's main process: one window on the editor's static build
// (served as app://photo/, a secure origin of its own), the window's bridge
// (files in the data folder, a save dialog, the clipboard), the app's menu,
// outside agents over localhost MCP, and updates from GitHub Releases.
import { appendFileSync, readFileSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { join, normalize, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

import type {
  GenerateRequest,
  GeneratorModel,
  WindowPicture,
} from '@photo/platform';
import {
  createDiskFiles,
  createDocumentWriter,
  createGeneratorHost,
  createPhotoKeeper,
  GENERATOR_MODELS,
  menuAccelerators,
  runtimeFor,
} from '@photo/platform-desktop/main';
import {
  app,
  BrowserWindow,
  ClipboardItem,
  clipboard,
  dialog,
  ipcMain,
  Menu,
  type MenuItemConstructorOptions,
  net,
  protocol,
  session,
  shell,
} from 'electron';

import { MCP_PORT, startAgents } from './agents';
import { CHANNELS } from './channels';
import { HIDDEN } from './hidden';
import { PROJECT_EXTENSION, pathsIn, startOpenFiles } from './open-files';
import { testEnv } from './test-env';

const SCHEME = 'app';
const ORIGIN = `${SCHEME}://photo`;
/** `pnpm dev`: the Next dev server instead of the build. */
const DEV_URL = testEnv('PHOTO_DESKTOP_DEV_URL');

// Tests keep their data apart, and listen where no installed copy does.
const USER_DATA = testEnv('PHOTO_DESKTOP_USER_DATA');
if (USER_DATA) app.setPath('userData', USER_DATA);
const port = Number(testEnv('PHOTO_DESKTOP_MCP_PORT') ?? MCP_PORT);

protocol.registerSchemesAsPrivileged([
  {
    scheme: SCHEME,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
      codeCache: true,
    },
  },
]);

/**
 * What the window may load: its own build, and the public CDNs the editor
 * loads heavy code from (AGENTS.md: fonts, decoders, models).
 * Inline scripts are Next's and the boot scripts'; WASM runs the decoders,
 * and the HEIC decoder (libheif, emscripten) also evaluates strings. The
 * window has no Node and runs only this build and those pinned files.
 * Code comes only from the packages and versions below (a module's `+esm`
 * imports included); data from the CDNs is checked against its SHA-256
 * where it is read. A new CDN script, or a new version, adds its path here.
 */
const SCRIPT_PACKAGES = [
  'heic-to@1.5.2',
  'libraw-wasm@1.6.0',
  'paper@0.16.0',
  'ag-psd@31.0.2',
  'pako@2.1.0',
  'base64-js@1.5.1',
  'pdfjs-dist@3.11.174',
  '@mediapipe/tasks-vision@1.1.0',
  'onnxruntime-web@1.30.0',
  'opentype.js@2.0.0',
  'nspell@2.1.5',
  'is-buffer@2.0.5',
].map((name) => `https://cdn.jsdelivr.net/npm/${name}/`);

const CSP = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' ${SCRIPT_PACKAGES.join(' ')}`,
  "worker-src 'self' blob:",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob: https://cdn.jsdelivr.net",
  "media-src 'self' data: blob:",
  "connect-src 'self' data: blob: https://cdn.jsdelivr.net https://storage.googleapis.com/mediapipe-models/ https://huggingface.co https://*.huggingface.co https://*.hf.co https://fonts.googleapis.com https://fonts.gstatic.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');

/**
 * What the window uses of the device: the fonts installed here (Local Font
 * Access), full screen, and writing to the clipboard. Everything else a
 * page may ask (the camera, the microphone, the screen, where the computer
 * is, notifications, MIDI, reading the clipboard…) is denied without asking.
 * A new device feature in the window adds its permission here.
 */
const ALLOWED = new Set([
  'local-fonts',
  'fullscreen',
  'clipboard-sanitized-write',
]);

function denyPermissions() {
  session.defaultSession.setPermissionRequestHandler(
    (_contents, permission, grant) => grant(ALLOWED.has(permission)),
  );
  session.defaultSession.setPermissionCheckHandler((_contents, permission) =>
    ALLOWED.has(permission),
  );
}

/**
 * Opens a file with the app the system picks for it (a .mcpb: Claude
 * Desktop). Resolves to '' or what went wrong. Tests write the path to a
 * file instead, so no other app starts.
 */
const openWithSystem = async (path: string) => {
  const log = testEnv('PHOTO_DESKTOP_OPEN_LOG');
  if (!log) return shell.openPath(path);
  appendFileSync(log, `${path}\n`);
  return '';
};

/** Links that leave the app: the browser, or the mail app. */
const openOutside = (url: string) => {
  if (/^(https?|mailto):/.test(url)) void shell.openExternal(url);
};

/**
 * A photo's address (shared/lib/studio-path.ts in the editor): the
 * studio's page, which opens what it names.
 */
const STUDIO_PATH = /^\/works\/[^/]+\/?$/;

/**
 * Serves the static build: `/` is index.html, a route is its .html file, a
 * photo's address the studio's page.
 */
function serveBuild() {
  const root = join(app.getAppPath(), 'out');
  protocol.handle(SCHEME, async (request) => {
    const { pathname } = new URL(request.url);
    let path = normalize(join(root, decodeURIComponent(pathname)));
    if (path !== root && !path.startsWith(root + sep)) {
      return new Response('Not found', { status: 404 });
    }
    if (STUDIO_PATH.test(pathname)) path = join(root, 'index.html');
    else if (pathname.endsWith('/')) path = join(path, 'index.html');
    else if (!/\.[a-z0-9]+$/i.test(pathname)) path = `${path}.html`;
    let response = await net.fetch(pathToFileURL(path).toString());
    if (!response.ok) {
      response = await net.fetch(
        pathToFileURL(join(root, '404.html')).toString(),
      );
    }
    const headers = new Headers(response.headers);
    headers.set('Content-Security-Policy', CSP);
    return new Response(response.body, { status: response.status, headers });
  });
}

/** Where projects are saved: picked in the save dialog, or opened before. */
/**
 * Where the person's photos are, to open a work's photo again: only paths
 * they dropped, picked or opened; never a copy of the photo.
 */
const photos = createPhotoKeeper(
  join(app.getPath('userData'), 'photo-sources.json'),
);

const documents = createDocumentWriter({
  async pick(fileName) {
    const name = String(fileName).endsWith(PROJECT_EXTENSION)
      ? String(fileName)
      : `${fileName}${PROJECT_EXTENSION}`;
    const options = {
      defaultPath: join(app.getPath('documents'), name),
      filters: [
        { name: 'Toollyst project', extensions: [PROJECT_EXTENSION.slice(1)] },
      ],
    };
    const { canceled, filePath } = main
      ? await dialog.showSaveDialog(main, options)
      : await dialog.showSaveDialog(options);
    return canceled || !filePath ? null : filePath;
  },
});

function handleBridge() {
  const files = createDiskFiles(join(app.getPath('userData'), 'files'));
  ipcMain.handle(CHANNELS.files.read, (_, path: string) => files.read(path));
  ipcMain.handle(
    CHANNELS.files.write,
    (_, path: string, data: Uint8Array | string) => files.write(path, data),
  );
  ipcMain.handle(CHANNELS.files.remove, (_, path: string) =>
    files.remove(path),
  );
  ipcMain.handle(CHANNELS.files.folders, (_, path: string) =>
    files.folders(path),
  );
  ipcMain.handle(CHANNELS.files.usage, () => files.usage());
  ipcMain.handle(
    CHANNELS.saveFile,
    async (event, fileName: string, data: Uint8Array) => {
      const owner = BrowserWindow.fromWebContents(event.sender);
      const options = {
        defaultPath: join(app.getPath('downloads'), String(fileName)),
      };
      const { canceled, filePath } = owner
        ? await dialog.showSaveDialog(owner, options)
        : await dialog.showSaveDialog(options);
      if (canceled || !filePath) return false;
      await writeFile(filePath, data);
      return true;
    },
  );
  ipcMain.handle(
    CHANNELS.saveDocument,
    (_, fileName: string, data: Uint8Array, path: string | null) =>
      documents.save(
        String(fileName),
        data,
        typeof path === 'string' ? path : null,
      ),
  );
  ipcMain.handle(
    CHANNELS.photos.remember,
    (_, path: string, how: 'picked' | 'opened') =>
      photos.remember(String(path), how === 'picked' ? 'picked' : 'opened'),
  );
  ipcMain.handle(CHANNELS.photos.open, (_, path: string) =>
    photos.open(String(path)),
  );
  ipcMain.handle(CHANNELS.photos.forget, (_, path: string) =>
    photos.forget(String(path)),
  );
  ipcMain.handle(CHANNELS.writeClipboard, (_, text: string) => {
    clipboard.writeText(String(text));
  });
  ipcMain.handle(CHANNELS.writeClipboardImage, (_, png: Uint8Array) =>
    clipboard.write([
      new ClipboardItem({
        'image/png': new Blob([new Uint8Array(png)], { type: 'image/png' }),
      }),
    ]),
  );
  handleGenerator();
  // The window as the person sees it, for an agent that looks.
  ipcMain.handle(
    CHANNELS.captureWindow,
    async (event, longestSide: number): Promise<WindowPicture> => {
      let image = await event.sender.capturePage();
      const { width, height } = image.getSize();
      const scale = Math.min(1, Number(longestSide) / Math.max(width, height));
      if (scale < 1) {
        image = image.resize({
          width: Math.round(width * scale),
          height: Math.round(height * scale),
          quality: 'good',
        });
      }
      const size = image.getSize();
      return {
        data: new Uint8Array(image.toJPEG(85)),
        type: 'image/jpeg',
        width: size.width,
        height: size.height,
      };
    },
  );
}

/**
 * The picture generator: stable-diffusion.cpp and its model in the data
 * folder, its server started when a picture is asked for.
 * PHOTO_DESKTOP_SD_SERVER (tests): a stand-in server script run by the
 * app's own Node in place of the downloaded build.
 */
const SD_SERVER = testEnv('PHOTO_DESKTOP_SD_SERVER');
const generator = createGeneratorHost({
  folder: join(app.getPath('userData'), 'generator'),
  models: GENERATOR_MODELS,
  runtime: runtimeFor(),
  ...(SD_SERVER
    ? {
        server: {
          command: process.execPath,
          args: [SD_SERVER],
          env: { ELECTRON_RUN_AS_NODE: '1' },
        },
      }
    : {}),
});
app.on('will-quit', () => generator.stop());

function handleGenerator() {
  const tasks = new Map<number, AbortController>();
  const run = async <T>(
    event: Electron.IpcMainInvokeEvent,
    task: number,
    work: (
      onProgress: (done: number, total: number) => void,
      signal: AbortSignal,
    ) => Promise<T>,
  ) => {
    const stop = new AbortController();
    tasks.set(task, stop);
    try {
      return await work((done, total) => {
        if (!event.sender.isDestroyed()) {
          event.sender.send(CHANNELS.generator.progress, task, done, total);
        }
      }, stop.signal);
    } finally {
      tasks.delete(task);
    }
  };
  ipcMain.handle(CHANNELS.generator.isKept, (_, model: GeneratorModel) =>
    generator.isKept(model),
  );
  ipcMain.handle(
    CHANNELS.generator.download,
    (event, task: number, model: GeneratorModel) =>
      run(event, task, (onProgress, signal) =>
        generator.download(model, onProgress, signal),
      ),
  );
  ipcMain.handle(CHANNELS.generator.remove, (_, model: GeneratorModel) =>
    generator.remove(model),
  );
  ipcMain.handle(
    CHANNELS.generator.generate,
    (event, task: number, request: GenerateRequest) =>
      run(event, task, (onProgress, signal) =>
        generator.generate(request, onProgress, signal),
      ),
  );
  ipcMain.on(CHANNELS.generator.cancel, (_, task: number) =>
    tasks.get(task)?.abort(),
  );
  ipcMain.handle(CHANNELS.generator.status, () => generator.status());
  ipcMain.handle(CHANNELS.generator.keepFor, (_, ms: number) =>
    generator.keepFor(ms),
  );
  ipcMain.handle(CHANNELS.generator.stop, () => generator.stop());
}

let main: BrowserWindow | null = null;

function createWindow() {
  main = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 360,
    minHeight: 560,
    title: 'Toollyst Photo',
    backgroundColor: '#0a0a0a',
    show: false,
    webPreferences: {
      preload: join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      backgroundThrottling: !HIDDEN,
    },
  });
  if (!HIDDEN) main.once('ready-to-show', () => main?.show());
  main.on('closed', () => {
    main = null;
  });
  const { webContents } = main;
  // The window stays on the app; links to anywhere else open in the browser.
  const isOwn = (url: string) =>
    url.startsWith(`${ORIGIN}/`) || (!!DEV_URL && url.startsWith(DEV_URL));
  webContents.setWindowOpenHandler(({ url }) => {
    openOutside(url);
    return { action: 'deny' };
  });
  webContents.on('will-navigate', (event, url) => {
    if (isOwn(url)) return;
    event.preventDefault();
    openOutside(url);
  });
  void main.loadURL(DEV_URL ?? `${ORIGIN}/`);
}

/** Brings the window up, making it again if it was closed (macOS keeps the app). */
function showWindow() {
  if (!main) {
    createWindow();
    return;
  }
  if (HIDDEN) return;
  if (main.isMinimized()) main.restore();
  main.show();
  main.focus();
}

/** The menu bar's keys: these until the window sends the person's (their keymap). */
let menuKeys: ReturnType<typeof menuAccelerators> = {
  'open-photos': 'CommandOrControl+O',
  'new-canvas': 'CommandOrControl+N',
  settings: 'CommandOrControl+,',
};

function buildMenu(chooseFiles: () => void) {
  const showConnections = () =>
    main?.webContents.send(CHANNELS.agents.showConnections);
  // Settings: the app menu on a Mac, the File menu elsewhere, as each system does.
  const settings: MenuItemConstructorOptions = {
    id: 'settings',
    label: 'Settings…',
    accelerator: menuKeys.settings,
    click: () => {
      showWindow();
      main?.webContents.send(CHANNELS.menuCommand, 'settings');
    },
  };
  const template: MenuItemConstructorOptions[] = [
    ...(process.platform === 'darwin'
      ? [
          {
            role: 'appMenu',
            submenu: [
              { role: 'about' },
              { type: 'separator' },
              settings,
              { type: 'separator' },
              { role: 'services' },
              { type: 'separator' },
              { role: 'hide' },
              { role: 'hideOthers' },
              { role: 'unhide' },
              { type: 'separator' },
              { role: 'quit' },
            ],
          } satisfies MenuItemConstructorOptions,
        ]
      : []),
    {
      label: 'File',
      submenu: [
        {
          id: 'new-canvas',
          label: 'New Canvas…',
          accelerator: menuKeys['new-canvas'],
          click: () => {
            showWindow();
            main?.webContents.send(CHANNELS.menuCommand, 'new-canvas');
          },
        },
        {
          id: 'open-photos',
          label: 'Open Photos…',
          accelerator: menuKeys['open-photos'],
          click: chooseFiles,
        },
        { type: 'separator' },
        {
          id: 'export-svg',
          label: 'Export as SVG…',
          click: () => {
            showWindow();
            main?.webContents.send(CHANNELS.menuCommand, 'export-svg');
          },
        },
        { type: 'separator' },
        ...(process.platform === 'darwin'
          ? []
          : [settings, { type: 'separator' } as const]),
        { role: process.platform === 'darwin' ? 'close' : 'quit' },
      ],
    },
    // Text editing only: the editor's own keys (⌘Z, ⌘R, ⌘J …) reach the page.
    {
      label: 'Edit',
      submenu: [
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'View',
      submenu: [
        { role: 'togglefullscreen' },
        // Not in the app people install.
        ...(app.isPackaged
          ? []
          : [
              {
                role: 'toggleDevTools' as const,
                accelerator: 'Alt+CommandOrControl+I',
              },
            ]),
      ],
    },
    {
      label: 'Agents',
      submenu: [
        { id: 'connections', label: 'Connections…', click: showConnections },
      ],
    },
    { role: 'windowMenu' },
    {
      role: 'help',
      submenu: [
        {
          id: 'feedback',
          label: 'Send Feedback…',
          click: () => {
            showWindow();
            main?.webContents.send(CHANNELS.menuCommand, 'feedback');
          },
        },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

/** Updates from GitHub Releases, in a packaged app only. */
async function checkForUpdates() {
  if (!app.isPackaged || testEnv('PHOTO_DESKTOP_NO_UPDATES')) return;
  try {
    const { autoUpdater } = await import('electron-updater');
    await autoUpdater.checkForUpdatesAndNotify();
  } catch {
    // Offline, or no release yet: the next start tries again.
  }
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  // Before ready: macOS hands over the files the app was opened with early.
  const openFiles = startOpenFiles({
    showWindow,
    allowDocument: documents.allow,
    allowPhoto: photos.opened,
  });
  openFiles.open(pathsIn(process.argv.slice(1)));

  app.on('second-instance', (_, argv) => {
    showWindow();
    openFiles.open(pathsIn(argv.slice(1)));
  });

  const agents = startAgents({
    dataFolder: app.getPath('userData'),
    port,
    window: () => main,
    allowPhoto: photos.opened,
    claudeExtension: {
      version: app.getVersion(),
      // The bridge, bundled next to the main process (build-electron.mjs).
      server: () =>
        readFileSync(join(__dirname, 'claude-extension.js'), 'utf8'),
      open: openWithSystem,
    },
  });

  void app.whenReady().then(() => {
    if (HIDDEN) app.dock?.hide();
    denyPermissions();
    serveBuild();
    handleBridge();
    const chooseFiles = () => void openFiles.choose();
    buildMenu(chooseFiles);
    // The person bound the menu's keys again (Settings › Keys).
    ipcMain.on(CHANNELS.menuKeys, (_, keys: unknown) => {
      menuKeys = menuAccelerators(keys, menuKeys);
      buildMenu(chooseFiles);
    });
    createWindow();
    void checkForUpdates();
    app.on('activate', () => {
      if (!main) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });

  app.on('will-quit', () => {
    void agents.stop();
  });
}
