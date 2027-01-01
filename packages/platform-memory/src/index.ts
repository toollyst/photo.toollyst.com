// The platform interfaces kept in memory, for tests and for running without a
// platform. They pass the same contracts as the web implementations.

import type {
  AgentHost,
  AgentSessions,
  ClaudeDesktopCheck,
  Clipboard,
  DocumentFiles,
  DocumentPlace,
  FileSaver,
  FileStore,
  InstalledFont,
  LocalFonts,
  Machine,
  OpenedFiles,
  PairedAgent,
  PhotoRef,
  PhotoSources,
  SaveFolder,
  SaveFolders,
  Settings,
  WatchedFolders,
} from '@photo/platform';
import {
  byPath,
  droppedEntries,
  endsInNothing,
  inPickedFolder,
  movedRoots,
  NotSaved,
  openedFilesQueue,
  savePath,
  WATCHED_TAIL,
} from '@photo/platform';

/** Settings kept in memory, for tests and for running without a platform. */
export function createMemorySettings(): Settings {
  const values = new Map<string, string>();
  return {
    get: (key) => values.get(key) ?? null,
    set: (key, value) => void values.set(key, value),
    remove: (key) => void values.delete(key),
  };
}

const parts = (path: string) => path.split('/').filter(Boolean);
const join = (path: string) => parts(path).join('/');

/** A file store in memory, with the same folder rules as a disk. */
export function createMemoryFileStore(): FileStore {
  const files = new Map<string, File>();
  return {
    available: async () => true,
    persist: async () => true,
    async read(path) {
      return files.get(join(path)) ?? null;
    },
    size: async (path) => files.get(join(path))?.size ?? null,
    async write(path, data) {
      const key = join(path);
      const name = parts(path).at(-1) ?? '';
      const blob = typeof data === 'string' ? new Blob([data]) : data;
      files.set(key, new File([blob], name, { type: blob.type }));
    },
    async remove(path) {
      const key = join(path);
      for (const name of [...files.keys()]) {
        if (name === key || name.startsWith(`${key}/`)) files.delete(name);
      }
    },
    async folders(path) {
      const prefix = join(path) ? `${join(path)}/` : '';
      const found = new Set<string>();
      for (const name of files.keys()) {
        if (!name.startsWith(prefix)) continue;
        const rest = name.slice(prefix.length).split('/');
        if (rest.length > 1) found.add(rest[0]);
      }
      return [...found].sort();
    },
    async usage() {
      let bytes = 0;
      for (const file of files.values()) bytes += file.size;
      return bytes;
    },
  };
}

/** Records what would have been saved, shared or copied. */
export function createMemoryFileSaver(): FileSaver & {
  saved: { name: string; data: Blob }[];
} {
  const saved: { name: string; data: Blob }[] = [];
  return {
    saved,
    save: async (data, name) => {
      saved.push({ name, data });
      return true;
    },
    canShare: () => false,
    share: async () => {
      throw new Error('Nothing to share to.');
    },
  };
}

/** Folders on a pretend disk: the person picks a new one each time, unless told to cancel, and its writes fail when told to. */
export function createMemorySaveFolders(): {
  folders: SaveFolders;
  read(folder: SaveFolder, path: string): Promise<string | null>;
  cancel(): void;
  reopened(): SaveFolders;
  fail(): void;
} {
  const disk = new Map<string, Map<string, Blob>>();
  const stamps = new WeakMap<Blob, number>();
  let clock = 0;
  let isCanceled = false;
  let isFailing = false;
  const filesOf = ({ id }: SaveFolder) => {
    const files = disk.get(id);
    if (!files) throw new Error('This folder was not picked.');
    return files;
  };
  const folders: SaveFolders = {
    async pick() {
      if (isCanceled) {
        isCanceled = false;
        return null;
      }
      const id = `/exports-${disk.size + 1}`;
      disk.set(id, new Map());
      return { id, name: id.slice(1) };
    },
    again: async (id) => (disk.has(id) ? { id, name: id.slice(1) } : null),
    async names(folder, inside) {
      const start = inside ? `${inside}/` : '';
      return [...filesOf(folder).keys()].flatMap((path) => {
        const name = path.slice(start.length);
        return path.startsWith(start) && !name.includes('/') ? name : [];
      });
    },
    async write(folder, path, data) {
      const files = filesOf(folder);
      savePath(path);
      if (isFailing) {
        isFailing = false;
        throw new NotSaved(new Error('ENOSPC'));
      }
      files.set(path, data);
      stamps.set(data, ++clock);
    },
    async stamp(folder, path) {
      savePath(path);
      const file = filesOf(folder).get(path);
      return file ? { size: file.size, modified: stamps.get(file) ?? 0 } : null;
    },
  };
  return {
    folders,
    read: async (folder, path) =>
      (await filesOf(folder).get(path)?.text()) ?? null,
    cancel: () => {
      isCanceled = true;
    },
    reopened: () => folders,
    fail: () => {
      isFailing = true;
    },
  };
}

/**
 * Documents on a pretend disk: the save dialog answers with the name it was
 * given (in a folder of its own each time), and `open` stands in for the
 * system opening a document kept there.
 */
export function createMemoryDocumentFiles(): {
  documents: DocumentFiles;
  read(place: DocumentPlace): Promise<Blob | null>;
  open(name: string, data: Blob): Promise<File>;
} {
  const disk = new Map<string, Blob>();
  const places = new WeakMap<File, DocumentPlace>();
  let folders = 0;
  return {
    documents: {
      async saveAs(data, fileName) {
        const place = { name: fileName, id: `/${++folders}/${fileName}` };
        disk.set(
          place.id,
          typeof data === 'function' ? await data(place) : data,
        );
        return place;
      },
      async save(place, data) {
        disk.set(place.id, data);
      },
      placeOf: (file) => places.get(file) ?? null,
      isAt: (place, ref) => place.id === ref,
    },
    read: async (place) => disk.get(place.id) ?? null,
    async open(name, data) {
      const place = { name, id: `/${++folders}/${name}` };
      disk.set(place.id, data);
      const file = new File([data], name);
      places.set(file, place);
      return file;
    },
  };
}

export function createMemoryClipboard(): Clipboard & {
  text: string;
  image: Blob | null;
} {
  const clipboard = {
    text: '',
    image: null as Blob | null,
    async writeText(text: string) {
      clipboard.text = text;
    },
    async writeImage(png: Blob) {
      clipboard.image = png;
    },
  };
  return clipboard;
}

/**
 * Pairings kept in memory, with no listener: `connect` stands in for an
 * agent opening a session with its token, as the desktop app's localhost
 * endpoint does. Claude Desktop is what `claudeDesktop` says (installed,
 * unless told otherwise), and opening it only counts.
 */
export type MemoryAgentHost = AgentHost & {
  /** The agents the Claude Desktop extension was installed for, in order. */
  installed: string[];
  /** Claude Desktop on the "computer": change it to look again. */
  claudeDesktop: ClaudeDesktopCheck;
  /** How many times Claude Desktop was opened. */
  openedClaudeDesktop: number;
  connect(token: string): Promise<{
    send(message: unknown): Promise<unknown>;
    /** The session's notifications so far, in order. */
    notified: unknown[];
    close(): void;
  }>;
};

export function createMemoryAgentHost({
  claudeDesktop = { supported: true, installed: true },
}: {
  claudeDesktop?: ClaudeDesktopCheck;
} = {}): MemoryAgentHost {
  let agents: PairedAgent[] = [];
  const tokens = new Map<string, string>();
  const listeners = new Set<() => void>();
  let served: AgentSessions | null = null;
  let nextSession = 0;
  let folders = 0;
  // Files on the "disk", and no dialog to ask the person with: outside an
  // agent's folders the answer is no.
  const disk = new Map<string, Uint8Array>();
  const allowed = (agentId: string, path: string) => {
    const agent = agents.find((candidate) => candidate.id === agentId);
    if (!agent?.folders.some((folder) => path.startsWith(`${folder}/`))) {
      throw new Error('The person did not allow it.');
    }
  };
  const changed = () => {
    for (const listener of listeners) listener();
  };
  const update = (id: string, change: Partial<PairedAgent>) => {
    agents = agents.map((agent) =>
      agent.id === id ? { ...agent, ...change } : agent,
    );
    changed();
  };
  const installed: string[] = [];
  const host: MemoryAgentHost = {
    installed,
    claudeDesktop,
    openedClaudeDesktop: 0,
    endpoint: async () => ({ url: 'memory://agents' }),
    agents: async () => agents,
    async pair(name, mode) {
      const agent: PairedAgent = {
        id: `agent-${agents.length + 1}-${Date.now()}`,
        name,
        mode,
        createdAt: Date.now(),
        lastSeenAt: null,
        sessions: 0,
        app: null,
        latency: null,
        folders: [],
        shareLocation: true,
      };
      const token = `memory-${crypto.randomUUID()}`;
      tokens.set(token, agent.id);
      agents = [...agents, agent];
      changed();
      return { agent, token };
    },
    setMode: async (id, mode) => update(id, { mode }),
    setShareLocation: async (id, shareLocation) =>
      update(id, { shareLocation }),
    async unpair(id) {
      agents = agents.filter((agent) => agent.id !== id);
      for (const [token, agent] of tokens) {
        if (agent === id) tokens.delete(token);
      }
      changed();
    },
    async addFolder(id) {
      const folder = `/memory/folder-${folders++}`;
      const agent = agents.find((candidate) => candidate.id === id);
      if (!agent) return null;
      update(id, { folders: [...agent.folders, folder] });
      return folder;
    },
    async removeFolder(id, folder) {
      const agent = agents.find((candidate) => candidate.id === id);
      if (agent) {
        update(id, {
          folders: agent.folders.filter((each) => each !== folder),
        });
      }
    },
    async openFile(agentId, path) {
      allowed(agentId, path);
      const data = disk.get(path);
      if (!data) throw new Error(`There is no file at ${path}.`);
      return {
        path,
        file: new File(
          [data as Uint8Array<ArrayBuffer>],
          path.split('/').at(-1) ?? path,
        ),
      };
    },
    async openFolder(agentId, path, options) {
      const folder = path.replace(/\/+$/, '');
      allowed(agentId, `${folder}/`);
      // Paths from the folder's own name, as a picked folder's are.
      const name = folder.split('/').at(-1) ?? folder;
      const paths = [...disk.keys()]
        .filter((each) => each.startsWith(`${folder}/`))
        .filter((each) =>
          inPickedFolder(`${name}/${each.slice(folder.length + 1)}`, options),
        )
        .sort(byPath);
      return { folder, paths };
    },
    async saveFile(agentId, path, data) {
      allowed(agentId, path);
      disk.set(path, new Uint8Array(await data.arrayBuffer()));
      return path;
    },
    async installClaudeExtension(token) {
      const id = tokens.get(token);
      if (!id) throw new Error('No agent is paired with this token.');
      installed.push(id);
      update(id, { app: 'claude-desktop' });
    },
    findClaudeDesktop: async () => ({ ...host.claudeDesktop }),
    async openClaudeDesktop() {
      if (!host.claudeDesktop.installed) {
        throw new Error('Claude Desktop is not installed.');
      }
      host.openedClaudeDesktop += 1;
    },
    onChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    serve(sessions) {
      served = sessions;
      return () => {
        if (served === sessions) served = null;
      };
    },
    onShowConnections: () => () => {},
    async connect(token) {
      const id = tokens.get(token);
      if (!id || !served) throw new Error('Not paired, or nothing serves.');
      const sessions = served;
      const session = `session-${nextSession++}`;
      const notified: unknown[] = [];
      await sessions.open(session, id, (message) => notified.push(message));
      const agent = agents.find((candidate) => candidate.id === id);
      update(id, {
        lastSeenAt: Date.now(),
        sessions: (agent?.sessions ?? 0) + 1,
        latency: 0,
      });
      return {
        send: (message) => sessions.message(session, message),
        notified,
        close() {
          sessions.close(session);
          const now = agents.find((candidate) => candidate.id === id);
          if (now) {
            const sessions = now.sessions - 1;
            update(id, { sessions, latency: sessions ? now.latency : null });
          }
        },
      };
    },
  };
  return host;
}

/** Files the system opens, by hand: `open` stands in for Finder or the menu. */
export function createMemoryOpenedFiles(): {
  opened: OpenedFiles;
  open(files: File[]): void;
} {
  const { opened, deliver } = openedFilesQueue();
  return { opened, open: deliver };
}

/**
 * Photos on a pretend disk: `opened` stands in for the person picking,
 * dropping or the system opening a photo kept there, which the app can find
 * again; `change`, `remove` and `revoke` for what happens to it meanwhile.
 * A file the disk doesn't hold (a pasted picture) is never remembered.
 */
export function createMemoryPhotoSources(): {
  sources: PhotoSources;
  opened(name: string, data: Uint8Array): Promise<File>;
  change(file: File, data: Uint8Array): Promise<void>;
  remove(file: File): Promise<void>;
  revoke(file: File): Promise<void>;
  /** The folder `pickFolder` hands out next, its files by their paths. */
  nextFolder(files: { path: string; data: Uint8Array }[]): void;
  /** Files opened from one folder, which `move` puts elsewhere, handing the first out again. */
  folder(
    files: { path: string; data: Uint8Array }[],
  ): Promise<{ files: File[]; move(): Promise<File> }>;
} {
  type Entry = {
    name: string;
    data: Uint8Array;
    modified: number;
    allowed: boolean;
  };
  const disk = new Map<string, Entry>();
  const pathOf = new WeakMap<File, string>();
  const remembered = new Map<PhotoRef, string>();
  let paths = 0;
  let clock = 0;
  let next: { path: string; data: Uint8Array }[] = [];
  /** The file at a path of the disk, as the app gets it. */
  const fileOf = (path: string) => {
    const { name, data, modified } = disk.get(path) as Entry;
    const file = new File([data as Uint8Array<ArrayBuffer>], name, {
      lastModified: modified,
    });
    pathOf.set(file, path);
    return file;
  };
  const put = (path: string, data: Uint8Array) => {
    const name = path.slice(path.lastIndexOf('/') + 1);
    disk.set(path, { name, data, modified: ++clock, allowed: true });
    return fileOf(path);
  };
  const entryOf = (file: File) => {
    const path = pathOf.get(file);
    return path ? disk.get(path) : undefined;
  };
  const found = (ref: PhotoRef) => {
    const path = remembered.get(ref);
    return path ? disk.get(path) : undefined;
  };
  return {
    sources: {
      pick: async () => null,
      async pickFolder(options) {
        const folder = next;
        next = [];
        return folder
          .filter(({ path }) => inPickedFolder(path, options))
          .sort((a, b) => byPath(a.path, b.path))
          .map(({ path, data }) => {
            return put(`/photos/${++paths}/${path}`, data);
          });
      },
      dropped: (transfer) => droppedEntries(transfer).files(),
      async remember(file) {
        const path = pathOf.get(file);
        if (!path || !disk.has(path)) return null;
        const ref = `memory-photo-${crypto.randomUUID()}`;
        remembered.set(ref, path);
        return ref;
      },
      async open(ref) {
        const entry = found(ref);
        if (!entry) return 'missing';
        if (!entry.allowed) return 'needs-permission';
        return new File([entry.data as Uint8Array<ArrayBuffer>], entry.name, {
          lastModified: entry.modified,
        });
      },
      has: async (ref) => !!found(ref),
      async stamp(ref) {
        const entry = found(ref);
        if (!entry) return null;
        return { size: entry.data.byteLength, modified: entry.modified };
      },
      async moved(from, to) {
        const [was, is] = [remembered.get(from), remembered.get(to)];
        const roots = was && is ? movedRoots(was, is) : null;
        const all: Record<string, string> = {};
        // One still there didn't move.
        if (!roots || found(from)) return all;
        for (const [ref, path] of [...remembered]) {
          if (disk.has(path) || !path.startsWith(`${roots.from}/`)) continue;
          const next = roots.to + path.slice(roots.from.length);
          if (ref === from || !disk.has(next)) continue;
          all[ref] = `memory-photo-${crypto.randomUUID()}`;
          remembered.set(all[ref], next);
        }
        return all;
      },
      async request(ref) {
        const entry = found(ref);
        if (!entry) return false;
        entry.allowed = true;
        return true;
      },
      async forget(ref) {
        remembered.delete(ref);
      },
    },
    opened: async (name, data) => put(`/photos/${++paths}/${name}`, data),
    async folder(files) {
      const folder = `/photos/${++paths}`;
      const opened = files.map(({ path, data }) =>
        put(`${folder}/${path}`, data),
      );
      return {
        files: opened,
        async move() {
          const to = `/moved/${++paths}`;
          for (const { path } of files) {
            const entry = disk.get(`${folder}/${path}`) as Entry;
            disk.delete(`${folder}/${path}`);
            disk.set(`${to}/${path}`, entry);
          }
          const [{ path }] = files;
          return fileOf(`${to}/${path}`);
        },
      };
    },
    async change(file, data) {
      const entry = entryOf(file);
      if (entry) Object.assign(entry, { data, modified: ++clock });
    },
    async remove(file) {
      const path = pathOf.get(file);
      if (path) disk.delete(path);
    },
    async revoke(file) {
      const entry = entryOf(file);
      if (entry) entry.allowed = false;
    },
    nextFolder(files) {
      next = files;
    },
  };
}

/** Folders on a pretend disk to watch: the person picks a new one each time, unless told to cancel, and a hand puts files in them. */
export function createMemoryWatchedFolders(): {
  watched: WatchedFolders;
  photos: PhotoSources;
  put(folder: SaveFolder, path: string, data: Uint8Array): Promise<void>;
  take(folder: SaveFolder, path: string): Promise<void>;
  gone(folder: SaveFolder): Promise<void>;
  cancel(): void;
  reopened(): WatchedFolders;
} {
  type Kept = { data: Uint8Array; modified: number };
  const { sources, opened } = createMemoryPhotoSources();
  const disk = new Map<string, Map<string, Kept>>();
  const picked = new Set<string>();
  const listeners = new Map<string, Set<() => void>>();
  let clock = 0;
  let count = 0;
  let isCanceled = false;
  const filesOf = (id: string) => (picked.has(id) ? disk.get(id) : undefined);
  const say = (id: string) => {
    for (const changed of listeners.get(id) ?? []) changed();
  };
  const watched: WatchedFolders = {
    async pick() {
      if (isCanceled) {
        isCanceled = false;
        return null;
      }
      const id = `/watched-${++count}`;
      disk.set(id, new Map());
      picked.add(id);
      return { id, name: id.slice(1) };
    },
    state: async (id) => (filesOf(id) ? 'here' : 'missing'),
    allow: async (id) => !!filesOf(id),
    async files(id, options) {
      const files = filesOf(id);
      if (!files) return null;
      return [...files].flatMap(([path, { data, modified }]) =>
        inPickedFolder(`folder/${path}`, options)
          ? { path, size: data.byteLength, modified }
          : [],
      );
    },
    async open(id, path) {
      const kept = filesOf(id)?.get(path);
      if (!kept || endsInNothing(kept.data.slice(-WATCHED_TAIL))) return null;
      return opened(path.slice(path.lastIndexOf('/') + 1), kept.data);
    },
    watch(id, changed) {
      const all = listeners.get(id) ?? new Set();
      listeners.set(id, all.add(changed));
      return () => {
        all.delete(changed);
      };
    },
    async forget(id) {
      picked.delete(id);
    },
  };
  return {
    watched,
    photos: sources,
    async put({ id }, path, data) {
      disk.get(id)?.set(path, { data, modified: ++clock });
      say(id);
    },
    async take({ id }, path) {
      disk.get(id)?.delete(path);
      say(id);
    },
    async gone({ id }) {
      disk.delete(id);
      say(id);
    },
    cancel: () => {
      isCanceled = true;
    },
    reopened: () => watched,
  };
}

/**
 * Installed fonts kept in memory: each a name and its file's bytes, for
 * tests (one stand-in font when none are given).
 */
export function createMemoryLocalFonts(
  installed: { font: InstalledFont; file: Blob }[] = [
    {
      font: {
        name: 'Stand-In',
        fullName: 'Stand In',
        family: 'Stand In',
        style: 'Regular',
      },
      file: new Blob([new Uint8Array([0, 1, 0, 0])]),
    },
  ],
): LocalFonts {
  return {
    list: async () => installed.map(({ font }) => font),
    read: async (name) =>
      installed.find(({ font }) => font.name === name)?.file ?? null,
  };
}

/**
 * A machine with the memory and free disk it is given (none by default),
 * for tests. It has no scratch folder: nothing here is a disk.
 */
export function createMemoryMachine({
  memory = null,
  freeDisk = null,
}: {
  memory?: number | null;
  freeDisk?: number | null;
} = {}): Machine {
  return {
    memory: async () => memory,
    freeDisk: async () => freeDisk,
    scratch: async () => null,
  };
}
