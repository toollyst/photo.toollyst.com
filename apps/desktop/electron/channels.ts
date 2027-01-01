// The IPC channels between the app and its window, named once for the main
// process and the preload script. The window reaches only these, through the
// bridge (window.photoDesktop); it never gets Node or Electron itself.

export const CHANNELS = {
  files: {
    open: 'files:open',
    /** window → main: the next part of a file it opened. */
    read: 'files:read',
    size: 'files:size',
    write: 'files:write',
    /** window → main: start writing a large file, its parts sent after. */
    startWrite: 'files:start-write',
    remove: 'files:remove',
    folders: 'files:folders',
    usage: 'files:usage',
  },
  machine: {
    memory: 'machine:memory',
    freeDisk: 'machine:free-disk',
  },
  saveFile: 'save-file',
  print: 'print',
  /** window → main: the parts of a file main started writing for it. */
  partWrites: {
    part: 'part-writes:part',
    finish: 'part-writes:finish',
    abort: 'part-writes:abort',
  },
  saveDocument: 'save-document',
  folders: {
    pick: 'folders:pick',
    has: 'folders:has',
    names: 'folders:names',
    stamp: 'folders:stamp',
    startWrite: 'folders:start-write',
    show: 'folders:show',
  },
  watched: {
    pick: 'watched:pick',
    has: 'watched:has',
    files: 'watched:files',
    ready: 'watched:ready',
    /** window → main: say when something in a folder changes, or no longer. */
    watch: 'watched:watch',
    unwatch: 'watched:unwatch',
    /** main → window: something in the folder may have changed. */
    changed: 'watched:changed',
    forget: 'watched:forget',
  },
  opened: {
    /** main → window: files the app was asked to open. */
    files: 'opened:files',
    /** window → main: it listens now; send what was kept. */
    listening: 'opened:listening',
  },
  photos: {
    /** window → main: remember a photo's path (read by the preload script). */
    remember: 'photos:remember',
    open: 'photos:open',
    /** window → main: the next part of a photo it opened. */
    read: 'photos:read',
    has: 'photos:has',
    stamp: 'photos:stamp',
    moved: 'photos:moved',
    forget: 'photos:forget',
    readBeside: 'photos:read-beside',
    writeBeside: 'photos:write-beside',
  },
  writeClipboard: 'clipboard:write',
  writeClipboardImage: 'clipboard:write-image',
  captureWindow: 'window:capture',
  /** main → window: a command from the menu bar. */
  menuCommand: 'menu:command',
  /** window → main: the menu bar's keys, as the person bound them. */
  menuKeys: 'menu:keys',
  /** window → main: what the editor's menus hold. */
  menuItems: 'menu:items',
  closing: {
    /** main → window: the app is about to close the window or quit; may it? */
    ask: 'closing:ask',
    /** window → main: it heard, and is writing what waits (or asking). */
    heard: 'closing:heard',
    /** window → main: whether the window may go. */
    answer: 'closing:answer',
  },
  agents: {
    endpoint: 'agents:endpoint',
    list: 'agents:list',
    pair: 'agents:pair',
    setMode: 'agents:set-mode',
    setShareLocation: 'agents:set-share-location',
    unpair: 'agents:unpair',
    addFolder: 'agents:add-folder',
    removeFolder: 'agents:remove-folder',
    openFile: 'agents:open-file',
    openFolder: 'agents:open-folder',
    saveFile: 'agents:save-file',
    /** window → main: make Claude Desktop's extension for a token and open it. */
    installClaudeExtension: 'agents:install-claude-extension',
    /** window → main: is Claude Desktop installed, can this Mac run it. */
    findClaudeDesktop: 'agents:find-claude-desktop',
    /** window → main: open Claude Desktop. */
    openClaudeDesktop: 'agents:open-claude-desktop',
    /** main → window: the agents or their sessions changed. */
    changed: 'agents:changed',
    /** main → window: the menu asks for Connections. */
    showConnections: 'agents:show-connections',
    /** window → main: it serves sessions from now on (or stops: false). */
    serve: 'agents:serve',
    /** main → window: open, pass a message to, or close a session. */
    call: 'agents:call',
    /** window → main: how a call went. */
    reply: 'agents:reply',
    /** window → main: a session's notification (a call's progress). */
    notify: 'agents:notify',
  },
} as const;

/** What the app asks of the window for an agent's session. */
export type SessionCall =
  | { id: number; type: 'open'; session: string; agentId: string }
  | { id: number; type: 'message'; session: string; message: unknown }
  | { id: number; type: 'close'; session: string; how?: 'cancel' | 'finish' }
  | { id: number; type: 'hang-up'; session: string; request: string | number };

/** A call before it has its id. */
export type SessionCallBody = SessionCall extends infer Call
  ? Call extends SessionCall
    ? Omit<Call, 'id'>
    : never
  : never;

export type SessionReply =
  | { id: number; ok: true; value: unknown }
  | { id: number; ok: false; error: string; auth: boolean };
