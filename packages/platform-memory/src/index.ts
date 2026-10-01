// The platform interfaces kept in memory, for tests and for running without a
// platform. They pass the same contracts as the web implementations.

import type {
  Clipboard,
  FileSaver,
  FileStore,
  Settings,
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
    save: (data, name) => void saved.push({ name, data }),
    canShare: () => false,
    share: async () => {
      throw new Error('Nothing to share to.');
    },
  };
}

export function createMemoryClipboard(): Clipboard & { text: string } {
  const clipboard = {
    text: '',
    async writeText(text: string) {
      clipboard.text = text;
    },
  };
  return clipboard;
}
