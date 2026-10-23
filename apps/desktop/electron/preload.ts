// The window's bridge to the app (window.photoDesktop, a DesktopBridge):
// every call is one IPC message on a named channel. The window gets no Node
// and no Electron.
import type { AgentSessions, AppCommand } from '@photo/platform';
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

// A Mac mouse's side buttons reach the page as buttons 3 and 4: Back and
// Forward, as in a browser. (Windows and Linux hand them to the window as
// app commands, which main turns into the same.)
if (process.platform === 'darwin') {
  window.addEventListener('mouseup', (event) => {
    if (event.button === 3) command('back');
    else if (event.button === 4) command('forward');
  });
}

const errorText = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

const bridge: DesktopBridge = {
  files: {
    read: (path) => ipcRenderer.invoke(CHANNELS.files.read, path),
    write: (path, data) => ipcRenderer.invoke(CHANNELS.files.write, path, data),
    remove: (path) => ipcRenderer.invoke(CHANNELS.files.remove, path),
    folders: (path) => ipcRenderer.invoke(CHANNELS.files.folders, path),
    usage: () => ipcRenderer.invoke(CHANNELS.files.usage),
  },
  saveFile: (fileName, data) =>
    ipcRenderer.invoke(CHANNELS.saveFile, fileName, data),
  saveDocument: (fileName, data, path) =>
    ipcRenderer.invoke(CHANNELS.saveDocument, fileName, data, path),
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
    forget: (path) => ipcRenderer.invoke(CHANNELS.photos.forget, path),
  },
  generator: {
    isKept: (model) => ipcRenderer.invoke(CHANNELS.generator.isKept, model),
    download: (task, model) =>
      ipcRenderer.invoke(CHANNELS.generator.download, task, model),
    remove: (model) => ipcRenderer.invoke(CHANNELS.generator.remove, model),
    generate: (task, request) =>
      ipcRenderer.invoke(CHANNELS.generator.generate, task, request),
    cancel: (task) => ipcRenderer.send(CHANNELS.generator.cancel, task),
    status: () => ipcRenderer.invoke(CHANNELS.generator.status),
    keepFor: (ms) => ipcRenderer.invoke(CHANNELS.generator.keepFor, ms),
    stop: () => ipcRenderer.invoke(CHANNELS.generator.stop),
    onProgress(listener) {
      const handler = (_: unknown, task: number, done: number, total: number) =>
        listener(task, done, total);
      ipcRenderer.on(CHANNELS.generator.progress, handler);
      return () => {
        ipcRenderer.off(CHANNELS.generator.progress, handler);
      };
    },
  },
  writeClipboard: (text) => ipcRenderer.invoke(CHANNELS.writeClipboard, text),
  writeClipboardImage: (png) =>
    ipcRenderer.invoke(CHANNELS.writeClipboardImage, png),
  onMenuCommand(listener) {
    menuListeners.add(listener);
    for (const command of earlyCommands.splice(0)) listener(command);
    return () => {
      menuListeners.delete(listener);
    };
  },
  setMenuKeys: (keys) => ipcRenderer.send(CHANNELS.menuKeys, keys),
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
    unpair: (id) => ipcRenderer.invoke(CHANNELS.agents.unpair, id),
    addFolder: (id) => ipcRenderer.invoke(CHANNELS.agents.addFolder, id),
    removeFolder: (id, folder) =>
      ipcRenderer.invoke(CHANNELS.agents.removeFolder, id, folder),
    openFile: (agentId, path) =>
      ipcRenderer.invoke(CHANNELS.agents.openFile, agentId, path),
    openFolder: (agentId, path, options) =>
      ipcRenderer.invoke(CHANNELS.agents.openFolder, agentId, path, options),
    saveFile: (agentId, path, data) =>
      ipcRenderer.invoke(CHANNELS.agents.saveFile, agentId, path, data),
    installClaudeExtension: (token) =>
      ipcRenderer.invoke(CHANNELS.agents.installClaudeExtension, token),
    findClaudeDesktop: () =>
      ipcRenderer.invoke(CHANNELS.agents.findClaudeDesktop),
    openClaudeDesktop: () =>
      ipcRenderer.invoke(CHANNELS.agents.openClaudeDesktop),
    onChange: (listener) => listen(CHANNELS.agents.changed, listener),
    onShowConnections: (listener) =>
      listen(CHANNELS.agents.showConnections, listener),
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
