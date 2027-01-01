// The desktop app's main process: one window on the editor's static build
// (served as app://photo/, a secure origin of its own), the window's bridge
// (files in the data folder, a save dialog, the clipboard), the app's menu,
// outside agents over localhost MCP, and updates from GitHub Releases.
import { appendFileSync, readFileSync } from 'node:fs';
import { join, normalize, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

import type { AppCommand, WindowPicture } from '@photo/platform';
import {
  createDiskFiles,
  createDocumentWriter,
  createFolderWatcher,
  createFolderWriter,
  createMachineInfo,
  createPhotoKeeper,
  lineKey,
  type MenuItems,
  menuAccelerators,
  menuItems,
  sameLines,
  startReplacing,
  windowKey,
} from '@photo/platform-desktop/main';
import {
  app,
  BrowserWindow,
  type BrowserWindowConstructorOptions,
  ClipboardItem,
  clipboard,
  dialog,
  Menu,
  type MenuItemConstructorOptions,
  net,
  protocol,
  screen,
  session,
  shell,
} from 'electron';

import { MCP_PORT, startAgents } from './agents';
import { CHANNELS } from './channels';
import { startClosing } from './closing';
import { CSP } from './csp';
import { HIDDEN } from './hidden';
import { handle, listen, trustAddresses } from './ipc';
import { PROJECT_EXTENSION, pathsIn, startOpenFiles } from './open-files';
import { addPartWrite, handlePartWrites } from './part-writes';
import { printWindow } from './print';
import { testEnv } from './test-env';
import { handleWatched } from './watches';

const SCHEME = 'app';
const ORIGIN = `${SCHEME}://photo`;
/** `pnpm dev`: the Next dev server instead of the build. */
const DEV_URL = testEnv('PHOTO_DESKTOP_DEV_URL');
/** The app's own addresses: its build, or the dev server. */
const isOwn = (url: string) =>
  url.startsWith(`${ORIGIN}/`) ||
  (!!DEV_URL && (url === DEV_URL || url.startsWith(`${DEV_URL}/`)));
// Only a window on them may message main (ipc.ts).
trustAddresses(isOwn);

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

/** Asks the person for a folder, in the system's dialog; null when they cancel. */
async function pickFolder(
  ...more: Electron.OpenDialogOptions['properties'] & string[]
): Promise<string | null> {
  const options: Electron.OpenDialogOptions = {
    defaultPath: app.getPath('pictures'),
    properties: ['openDirectory', ...more],
  };
  const { canceled, filePaths } = main
    ? await dialog.showOpenDialog(main, options)
    : await dialog.showOpenDialog(options);
  return canceled ? null : (filePaths[0] ?? null);
}

/** Folders the person has the app watch for photos that come there. */
const watched = createFolderWatcher({
  listFile: join(app.getPath('userData'), 'watched-folders.json'),
  pick: () => pickFolder(),
  remember(path) {
    photos.opened(path);
    return photos.remember(path, 'opened');
  },
});
/** Where the person sends their exports: folders they picked, and no other. */
const folders = createFolderWriter({
  listFile: join(app.getPath('userData'), 'export-folders.json'),
  pick: () => pickFolder('createDirectory'),
});

function handleBridge() {
  handlePartWrites();
  const files = createDiskFiles(join(app.getPath('userData'), 'files'));
  handle(CHANNELS.files.open, (_, path: string) => files.open(path));
  handle(CHANNELS.files.read, (_, path: string, at: number, modified: number) =>
    files.read(path, at, modified),
  );
  handle(CHANNELS.files.size, (_, path: string) => files.size(path));
  handle(CHANNELS.files.write, (_, path: string, data: Uint8Array | string) =>
    files.write(path, data),
  );
  handle(CHANNELS.files.startWrite, async (event, path: string) =>
    addPartWrite(event.sender, await files.startWrite(String(path))),
  );
  handle(CHANNELS.files.remove, (_, path: string) => files.remove(path));
  handle(CHANNELS.files.folders, (_, path: string) => files.folders(path));
  handle(CHANNELS.files.usage, () => files.usage());
  const machine = createMachineInfo(app.getPath('userData'));
  handle(CHANNELS.machine.memory, () => machine.memory());
  handle(CHANNELS.machine.freeDisk, () => machine.freeDisk());
  handle(CHANNELS.print, (event, paper: { width: number; height: number }) =>
    printWindow(event.sender, paper),
  );
  handle(CHANNELS.saveFile, async (event, fileName: string) => {
    const owner = BrowserWindow.fromWebContents(event.sender);
    const options = {
      defaultPath: join(app.getPath('downloads'), String(fileName)),
    };
    const { canceled, filePath } = owner
      ? await dialog.showSaveDialog(owner, options)
      : await dialog.showSaveDialog(options);
    if (canceled || !filePath) return null;
    // Written whole, in parts: a failed Export leaves the file it
    // replaces (RT-183), and one past 2 GB comes in (RT-188).
    return addPartWrite(event.sender, await startReplacing(filePath));
  });
  handle(
    CHANNELS.saveDocument,
    async (event, fileName: string, path: string | null) => {
      const started = await documents.start(
        String(fileName),
        typeof path === 'string' ? path : null,
      );
      return (
        started && {
          id: addPartWrite(event.sender, started.whole),
          path: started.path,
        }
      );
    },
  );
  handle(CHANNELS.folders.pick, () => folders.pick());
  handle(CHANNELS.folders.has, (_, folder: string) =>
    folders.has(String(folder)),
  );
  handle(CHANNELS.folders.names, (_, folder: string, inside: string | null) =>
    folders.names(String(folder), inside === null ? null : String(inside)),
  );
  handle(CHANNELS.folders.stamp, (_, folder: string, path: string) =>
    folders.stamp(String(folder), String(path)),
  );
  handle(
    CHANNELS.folders.startWrite,
    async (event, folder: string, path: string) =>
      addPartWrite(
        event.sender,
        await folders.start(String(folder), String(path)),
      ),
  );
  handle(
    CHANNELS.folders.show,
    async (_, folder: string, path: string | null) => {
      const place = await folders.placeOf(
        String(folder),
        path === null ? null : String(path),
      );
      if (path === null || testEnv('PHOTO_DESKTOP_OPEN_LOG')) {
        await openWithSystem(place);
      } else shell.showItemInFolder(place);
    },
  );
  handleWatched(watched);
  handle(
    CHANNELS.photos.remember,
    (_, path: string, how: 'picked' | 'opened') =>
      photos.remember(String(path), how === 'picked' ? 'picked' : 'opened'),
  );
  handle(CHANNELS.photos.open, (_, path: string) => photos.open(String(path)));
  handle(
    CHANNELS.photos.read,
    (_, path: string, at: number, modified: number) =>
      photos.read(String(path), Number(at), Number(modified)),
  );
  handle(CHANNELS.photos.has, (_, path: string) => photos.has(String(path)));
  handle(CHANNELS.photos.stamp, (_, path: string) =>
    photos.stamp(String(path)),
  );
  handle(CHANNELS.photos.moved, (_, from: string, to: string) =>
    photos.moved(String(from), String(to)),
  );
  handle(CHANNELS.photos.forget, (_, path: string) =>
    photos.forget(String(path)),
  );
  const beside = (name: unknown) => (name === 'after' ? 'after' : 'instead');
  handle(CHANNELS.photos.readBeside, (_, path: string, name: string) =>
    photos.readBeside(String(path), beside(name)),
  );
  handle(
    CHANNELS.photos.writeBeside,
    (_, path: string, name: string, text: string) =>
      photos.writeBeside(String(path), beside(name), String(text)),
  );
  handle(CHANNELS.writeClipboard, (_, text: string) => {
    clipboard.writeText(String(text));
  });
  handle(CHANNELS.writeClipboardImage, (_, png: Uint8Array) =>
    clipboard.write([
      new ClipboardItem({
        'image/png': new Blob([new Uint8Array(png)], { type: 'image/png' }),
      }),
    ]),
  );
  // The window as the person sees it, for an agent that looks.
  handle(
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

let main: BrowserWindow | null = null;
/** Asks the window before it closes or the app quits (RT-170). */
let closing: ReturnType<typeof startClosing> | null = null;

/** The window the editor puts the photo in once more, by its name (`features/screens`). */
const SECOND_SCREEN = 'toollyst-second-screen';

/** On another screen than the editor's where there is one, all of it; else a window over this one. */
function secondScreen(): BrowserWindowConstructorOptions {
  const here = main && screen.getDisplayMatching(main.getBounds());
  const other = screen.getAllDisplays().find(({ id }) => id !== here?.id);
  return {
    ...(other?.workArea ?? { width: 1100, height: 760 }),
    title: 'Toollyst Photo',
    backgroundColor: '#0a0a0a',
    show: !HIDDEN,
    webPreferences: {
      // Drawn by the editor's own window; it has no way to the app itself.
      preload: undefined,
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      backgroundThrottling: !HIDDEN,
    },
  };
}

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
  closing?.watch(main);
  // Only macOS tells of it: counter-clockwise, in degrees.
  main.on('rotate-gesture', (_, rotation) => {
    const command: AppCommand = `turn:${-rotation || 0}`;
    main?.webContents.send(CHANNELS.menuCommand, command);
  });
  main.on('closed', () => {
    main = null;
  });
  // Back and Forward from a trackpad's swipe between pages (macOS) and a
  // mouse's side buttons (Windows, Linux), as the Go menu's.
  const go = (command: 'back' | 'forward') =>
    main?.webContents.send(CHANNELS.menuCommand, command);
  main.on('swipe', (_, direction) => {
    if (direction === 'left') go('back');
    else if (direction === 'right') go('forward');
  });
  main.on('app-command', (_, command) => {
    if (command === 'browser-backward') go('back');
    else if (command === 'browser-forward') go('forward');
  });
  const { webContents } = main;
  // The window stays on the app; links to anywhere else open in the browser.
  webContents.setWindowOpenHandler(({ url, frameName }) => {
    if (url === 'about:blank' && frameName === SECOND_SCREEN) {
      return { action: 'allow', overrideBrowserWindowOptions: secondScreen() };
    }
    openOutside(url);
    return { action: 'deny' };
  });
  webContents.on('did-create-window', (window) => {
    // The photo and nothing else: it goes nowhere, and goes with the editor.
    window.setMenuBarVisibility(false);
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    window.webContents.on('will-navigate', (event) => event.preventDefault());
    main?.once('closed', () => {
      if (!window.isDestroyed()) window.destroy();
    });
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
  'select-all': 'CommandOrControl+A',
  back: 'CommandOrControl+Left',
  forward: 'CommandOrControl+Right',
};

/** What the editor filled the menus with last: what can be done with the photo. */
let editorItems: MenuItems = {};

/** The editor's lines of one menu, a line between its groups. */
const linesOf = (
  menu: keyof MenuItems,
  end: 'line' | 'none' = 'line',
): MenuItemConstructorOptions[] =>
  (editorItems[menu] ?? []).flatMap((group, at, all) => [
    ...group.map(
      ({ id, label, key, enabled }): MenuItemConstructorOptions => ({
        id: `do:${id}`,
        label,
        enabled,
        ...lineKey(key, process.platform),
        click: (_, __, event) => {
          showWindow();
          main?.webContents.send(
            CHANNELS.menuCommand,
            `${event?.triggeredByAccelerator ? 'key' : 'do'}:${id}`,
          );
        },
      }),
    ),
    ...(end === 'line' || at < all.length - 1
      ? [{ type: 'separator' } as const]
      : []),
  ]);

/** Fills the menus with what the editor says; made again only when a line is another. */
function fillMenus(sent: unknown, chooseFiles: () => void) {
  const next = menuItems(sent);
  const same = sameLines(next, editorItems);
  editorItems = next;
  if (!same) return buildMenu(chooseFiles);
  const menu = Menu.getApplicationMenu();
  for (const { id, enabled } of Object.values(next).flat(2)) {
    const line = menu?.getMenuItemById(`do:${id}`);
    if (line) line.enabled = enabled;
  }
}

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
        ...linesOf('file'),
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
    // The editor's own keys (⌘Z, ⌘J …) reach the page, which acts on them.
    // Select All is the text's where the keyboard is in some, else the photo's.
    {
      label: 'Edit',
      submenu: [
        ...linesOf('edit'),
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        {
          id: 'select-all',
          label: 'Select All',
          accelerator: menuKeys['select-all'],
          click: () =>
            main?.webContents.send(CHANNELS.menuCommand, 'select-all'),
        },
        // Bound to another key, ⌘A is still a text's own: on a Mac it is
        // only what the menu makes of it.
        ...(menuKeys['select-all'] === 'CommandOrControl+A'
          ? []
          : [{ role: 'selectAll', visible: false } as const]),
      ],
    },
    ...(['layer', 'select'] as const).flatMap(
      (menu): MenuItemConstructorOptions[] =>
        editorItems[menu]?.length
          ? [
              {
                label: menu === 'layer' ? 'Layer' : 'Select',
                submenu: linesOf(menu, 'none'),
              },
            ]
          : [],
    ),
    {
      label: 'View',
      submenu: [
        ...linesOf('view'),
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
    // Back and Forward through what the studio showed, as a browser's. Their
    // keys (⌘← ⌘→) are a text field's too: the window takes them outside one.
    {
      label: 'Go',
      submenu: [
        {
          id: 'back',
          label: 'Back',
          ...windowKey(menuKeys.back, process.platform),
          click: () => main?.webContents.send(CHANNELS.menuCommand, 'back'),
        },
        {
          id: 'forward',
          label: 'Forward',
          ...windowKey(menuKeys.forward, process.platform),
          click: () => main?.webContents.send(CHANNELS.menuCommand, 'forward'),
        },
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

/**
 * Whether electron-builder signs this build (scripts/signed.mjs, baked in
 * by build-electron.mjs). An unsigned app would install whatever a release
 * says, so it never looks for updates (RT-101).
 */
declare const __SIGNED_BUILD__: boolean;

/** Updates from GitHub Releases, in a signed, packaged app only. */
async function checkForUpdates() {
  if (!__SIGNED_BUILD__ || !app.isPackaged) return;
  if (testEnv('PHOTO_DESKTOP_NO_UPDATES')) return;
  try {
    const { autoUpdater } = await import('electron-updater');
    autoUpdater.logger = console;
    await autoUpdater.checkForUpdatesAndNotify();
  } catch (error) {
    // Offline, or no release yet: the next start tries again. Said, so a
    // broken update (a bad signature, a missing file) is seen.
    console.error('Looking for updates failed:', error);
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
    closing = startClosing(() => main);
    const chooseFiles = () => void openFiles.choose();
    buildMenu(chooseFiles);
    // The person bound the menu's keys again (Settings › Keys).
    listen(CHANNELS.menuKeys, (_, keys: unknown) => {
      menuKeys = menuAccelerators(keys, menuKeys);
      buildMenu(chooseFiles);
    });
    listen(CHANNELS.menuItems, (_, sections: unknown) =>
      fillMenus(sections, chooseFiles),
    );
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
