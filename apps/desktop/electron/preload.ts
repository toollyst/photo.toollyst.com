// The window's bridge to the app (window.photoDesktop, a DesktopBridge):
// every call is one IPC message on a named channel. The window gets no Node
// and no Electron.
import type { AgentSessions, AppCommand, Closing } from '@photo/platform';
import type { DesktopBridge, OpenedFile } from '@photo/platform-desktop';
import { contextBridge, ipcRenderer, webUtils } from 'electron';

import { CHANNELS, type SessionCall, type SessionReply } from './channels';

const listen = (channel: string, listener: () => void) => {
  const handler = () => listener();
  ipcRenderer.on(channel, handler);
  return () => {
    ipcRenderer.off(channel, handler);
  };
};

// Menu commands that come before the editor listens (⌘N at launch) wait.
const menuListeners = new Set<(command: AppCommand) => void>();
const earlyCommands: AppCommand[] = [];
const command = (command: AppCommand) => {
  if (!menuListeners.size) earlyCommands.push(command);
  for (const listener of menuListeners) listener(command);
};
ipcRenderer.on(CHANNELS.menuCommand, (_, sent: AppCommand) => command(sent));

// The menu's Agents › Connections…, the same: asked for before the editor
// listens, it waits.
const connectionsListeners = new Set<() => void>();
let earlyConnections = false;
ipcRenderer.on(CHANNELS.agents.showConnections, () => {
  if (!connectionsListeners.size) earlyConnections = true;
  for (const listener of connectionsListeners) listener();
});

// A Mac mouse's side buttons reach the page as buttons 3 and 4: Back and
// Forward, as in a browser. (Windows and Linux hand them to the window as
// app commands, which main turns into the same.)
if (process.platform === 'darwin') {
  window.addEventListener('mouseup', (event) => {
    if (event.button === 3) command('back');
    else if (event.button === 4) command('forward');
  });
}

// The app asks before its window closes or it quits: the editor answers
// (it writes what waits, and asks the person when something would be
// lost). Heard at once, so the app knows the window is alive; until the
// editor answers anything, the window just goes.
let closingAsker: ((closing: Closing) => Promise<boolean>) | null = null;
ipcRenderer.on(CHANNELS.closing.ask, (_, id: number, closing: Closing) => {
  ipcRenderer.send(CHANNELS.closing.heard, id);
  const asker = closingAsker;
  void (asker ? asker(closing) : Promise.resolve(true)).then(
    (close) => ipcRenderer.send(CHANNELS.closing.answer, id, close),
    () => ipcRenderer.send(CHANNELS.closing.answer, id, true),
  );
});

const errorText = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

const bridge: DesktopBridge = {
  files: {
    open: (path) => ipcRenderer.invoke(CHANNELS.files.open, path),
    read: (path, at, modified) =>
      ipcRenderer.invoke(CHANNELS.files.read, path, at, modified),
    size: (path) => ipcRenderer.invoke(CHANNELS.files.size, path),
    write: (path, data) => ipcRenderer.invoke(CHANNELS.files.write, path, data),
    startWrite: (path) => ipcRenderer.invoke(CHANNELS.files.startWrite, path),
    remove: (path) => ipcRenderer.invoke(CHANNELS.files.remove, path),
    folders: (path) => ipcRenderer.invoke(CHANNELS.files.folders, path),
    usage: () => ipcRenderer.invoke(CHANNELS.files.usage),
  },
  machine: {
    memory: () => ipcRenderer.invoke(CHANNELS.machine.memory),
    freeDisk: () => ipcRenderer.invoke(CHANNELS.machine.freeDisk),
  },
  print: (paper) => ipcRenderer.invoke(CHANNELS.print, paper),
  saveFile: (fileName) => ipcRenderer.invoke(CHANNELS.saveFile, fileName),
  parts: {
    write: (id, part) => ipcRenderer.invoke(CHANNELS.partWrites.part, id, part),
    finish: (id) => ipcRenderer.invoke(CHANNELS.partWrites.finish, id),
    abort: (id) => ipcRenderer.invoke(CHANNELS.partWrites.abort, id),
  },
  saveDocument: (fileName, path) =>
    ipcRenderer.invoke(CHANNELS.saveDocument, fileName, path),
  folders: {
    pick: () => ipcRenderer.invoke(CHANNELS.folders.pick),
    has: (folder) => ipcRenderer.invoke(CHANNELS.folders.has, folder),
    names: (folder, inside) =>
      ipcRenderer.invoke(CHANNELS.folders.names, folder, inside),
    stamp: (folder, path) =>
      ipcRenderer.invoke(CHANNELS.folders.stamp, folder, path),
    startWrite: (folder, path) =>
      ipcRenderer.invoke(CHANNELS.folders.startWrite, folder, path),
    show: (folder, path) =>
      ipcRenderer.invoke(CHANNELS.folders.show, folder, path),
  },
  watched: {
    pick: () => ipcRenderer.invoke(CHANNELS.watched.pick),
    has: (folder) => ipcRenderer.invoke(CHANNELS.watched.has, folder),
    files: (folder, options) =>
      ipcRenderer.invoke(CHANNELS.watched.files, folder, options),
    ready: (folder, path) =>
      ipcRenderer.invoke(CHANNELS.watched.ready, folder, path),
    watch(folder, changed) {
      const handler = (_: unknown, which: string) => {
        if (which === folder) changed();
      };
      ipcRenderer.on(CHANNELS.watched.changed, handler);
      ipcRenderer.send(CHANNELS.watched.watch, folder);
      return () => {
        ipcRenderer.off(CHANNELS.watched.changed, handler);
        ipcRenderer.send(CHANNELS.watched.unwatch, folder);
      };
    },
    forget: (folder) => ipcRenderer.invoke(CHANNELS.watched.forget, folder),
  },
  photos: {
    // A dropped or picked file's path is read here, never named by the
    // window; otherwise only a path the app itself opened (main checks).
    remember(file, openedPath) {
      const picked = webUtils.getPathForFile(file);
      if (picked) {
        return ipcRenderer.invoke(CHANNELS.photos.remember, picked, 'picked');
      }
      return openedPath
        ? ipcRenderer.invoke(CHANNELS.photos.remember, openedPath, 'opened')
        : Promise.resolve(null);
    },
    open: (path) => ipcRenderer.invoke(CHANNELS.photos.open, path),
    read: (path, at, modified) =>
      ipcRenderer.invoke(CHANNELS.photos.read, path, at, modified),
    has: (path) => ipcRenderer.invoke(CHANNELS.photos.has, path),
    stamp: (path) => ipcRenderer.invoke(CHANNELS.photos.stamp, path),
    moved: (from, to) => ipcRenderer.invoke(CHANNELS.photos.moved, from, to),
    forget: (path) => ipcRenderer.invoke(CHANNELS.photos.forget, path),
    readBeside: (path, name) =>
      ipcRenderer.invoke(CHANNELS.photos.readBeside, path, name),
    writeBeside: (path, name, text) =>
      ipcRenderer.invoke(CHANNELS.photos.writeBeside, path, name, text),
  },
  writeClipboard: (text) => ipcRenderer.invoke(CHANNELS.writeClipboard, text),
  writeClipboardImage: (png) =>
    ipcRenderer.invoke(CHANNELS.writeClipboardImage, png),
  onMenuCommand(listener) {
    menuListeners.add(listener);
    // To each that listens as the page starts: one alone knows what it is for.
    for (const command of earlyCommands) listener(command);
    setTimeout(() => earlyCommands.splice(0));
    return () => {
      menuListeners.delete(listener);
    };
  },
  setMenuKeys: (keys) => ipcRenderer.send(CHANNELS.menuKeys, keys),
  setMenuItems: (sections) => ipcRenderer.send(CHANNELS.menuItems, sections),
  onClosing(asker) {
    closingAsker = asker;
    return () => {
      if (closingAsker === asker) closingAsker = null;
    };
  },
  captureWindow: (longestSide) =>
    ipcRenderer.invoke(CHANNELS.captureWindow, longestSide),
  onOpenFiles(listener) {
    const handler = (_: unknown, files: OpenedFile[]) => listener(files);
    ipcRenderer.on(CHANNELS.opened.files, handler);
    ipcRenderer.send(CHANNELS.opened.listening);
    return () => {
      ipcRenderer.off(CHANNELS.opened.files, handler);
    };
  },
  agents: {
    endpoint: () => ipcRenderer.invoke(CHANNELS.agents.endpoint),
    agents: () => ipcRenderer.invoke(CHANNELS.agents.list),
    pair: (name, mode) => ipcRenderer.invoke(CHANNELS.agents.pair, name, mode),
    setMode: (id, mode) =>
      ipcRenderer.invoke(CHANNELS.agents.setMode, id, mode),
    setShareLocation: (id, share) =>
      ipcRenderer.invoke(CHANNELS.agents.setShareLocation, id, share),
    unpair: (id) => ipcRenderer.invoke(CHANNELS.agents.unpair, id),
    addFolder: (id) => ipcRenderer.invoke(CHANNELS.agents.addFolder, id),
    removeFolder: (id, folder) =>
      ipcRenderer.invoke(CHANNELS.agents.removeFolder, id, folder),
    openFile: (agentId, path) =>
      ipcRenderer.invoke(CHANNELS.agents.openFile, agentId, path),
    openFolder: (agentId, path, options) =>
      ipcRenderer.invoke(CHANNELS.agents.openFolder, agentId, path, options),
    saveFile: (agentId, path) =>
      ipcRenderer.invoke(CHANNELS.agents.saveFile, agentId, path),
    installClaudeExtension: (token) =>
      ipcRenderer.invoke(CHANNELS.agents.installClaudeExtension, token),
    findClaudeDesktop: () =>
      ipcRenderer.invoke(CHANNELS.agents.findClaudeDesktop),
    openClaudeDesktop: () =>
      ipcRenderer.invoke(CHANNELS.agents.openClaudeDesktop),
    onChange: (listener) => listen(CHANNELS.agents.changed, listener),
    onShowConnections(listener) {
      connectionsListeners.add(listener);
      if (earlyConnections) {
        earlyConnections = false;
        listener();
      }
      return () => {
        connectionsListeners.delete(listener);
      };
    },
    serve(sessions: AgentSessions) {
      const handler = async (_: unknown, call: SessionCall) => {
        let reply: SessionReply;
        try {
          const value =
            call.type === 'open'
              ? await sessions.open(call.session, call.agentId, (message) =>
                  ipcRenderer.send(CHANNELS.agents.notify, {
                    session: call.session,
                    message,
                  }),
                )
              : call.type === 'message'
                ? await sessions.message(call.session, call.message)
                : call.type === 'hang-up'
                  ? sessions.hangUp(call.session, call.request)
                  : sessions.close(call.session, call.how);
          reply = { id: call.id, ok: true, value: value ?? null };
        } catch (error) {
          reply = {
            id: call.id,
            ok: false,
            error: errorText(error),
            auth: error instanceof Error && error.name === 'AuthError',
          };
        }
        ipcRenderer.send(CHANNELS.agents.reply, reply);
      };
      ipcRenderer.on(CHANNELS.agents.call, handler);
      ipcRenderer.send(CHANNELS.agents.serve, true);
      return () => {
        ipcRenderer.off(CHANNELS.agents.call, handler);
        ipcRenderer.send(CHANNELS.agents.serve, false);
      };
    },
  },
};

contextBridge.exposeInMainWorld('photoDesktop', bridge);
