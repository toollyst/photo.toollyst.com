// The window's bridge to the app (window.photoDesktop, a DesktopBridge):
// every call is one IPC message on a named channel. The window gets no Node
// and no Electron.
import type { AgentSessions, AppCommand } from '@photo/platform';
import type { DesktopBridge, OpenedFile } from '@photo/platform-desktop';
import { contextBridge, ipcRenderer } from 'electron';

import { CHANNELS, type SessionCall, type SessionReply } from './channels';

const listen = (channel: string, listener: () => void) => {
  const handler = () => listener();
  ipcRenderer.on(channel, handler);
  return () => {
    ipcRenderer.off(channel, handler);
  };
};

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
  writeClipboard: (text) => ipcRenderer.invoke(CHANNELS.writeClipboard, text),
  onMenuCommand(listener) {
    const handler = (_: unknown, command: AppCommand) => listener(command);
    ipcRenderer.on(CHANNELS.menuCommand, handler);
    return () => {
      ipcRenderer.off(CHANNELS.menuCommand, handler);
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
    unpair: (id) => ipcRenderer.invoke(CHANNELS.agents.unpair, id),
    onChange: (listener) => listen(CHANNELS.agents.changed, listener),
    onShowConnections: (listener) =>
      listen(CHANNELS.agents.showConnections, listener),
    serve(sessions: AgentSessions) {
      const handler = async (_: unknown, call: SessionCall) => {
        let reply: SessionReply;
        try {
          const value =
            call.type === 'open'
              ? await sessions.open(call.session, call.agentId)
              : call.type === 'message'
                ? await sessions.message(call.session, call.message)
                : sessions.close(call.session);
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
