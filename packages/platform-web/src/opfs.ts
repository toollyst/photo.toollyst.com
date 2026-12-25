/**
 * Minimal helpers for the Origin Private File System (OPFS).
 * Files never leave the browser. Paths use `/` between folders.
 */

const split = (path: string) => path.split('/').filter(Boolean);

async function getOpfsRoot(): Promise<FileSystemDirectoryHandle | null> {
  try {
    if (typeof navigator === 'undefined' || !navigator.storage?.getDirectory) {
      return null;
    }
    return await navigator.storage.getDirectory();
  } catch {
    // Private windows in some browsers expose the API but refuse access.
    return null;
  }
}

export async function isOpfsAvailable(): Promise<boolean> {
  const root = await getOpfsRoot();
  if (!root) return false;
  try {
    const probe = await root.getFileHandle('.probe', { create: true });
    await writeHandle(probe, new Blob(['ok']), ['.probe']);
    await root.removeEntry('.probe');
    return true;
  } catch {
    return false;
  }
}

async function getDirectory(
  parts: string[],
  create: boolean,
): Promise<FileSystemDirectoryHandle | null> {
  let dir = await getOpfsRoot();
  for (const part of parts) {
    if (!dir) return null;
    try {
      dir = await dir.getDirectoryHandle(part, { create });
    } catch {
      return null;
    }
  }
  return dir;
}

/* Safari has long lacked createWritable() on the main thread, so fall back to a
   worker that writes with a sync access handle. */
const WORKER_SOURCE = `
self.onmessage = async (event) => {
  const { id, parts, blob } = event.data;
  try {
    let dir = await navigator.storage.getDirectory();
    for (const part of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(part, { create: true });
    const file = await dir.getFileHandle(parts[parts.length - 1], { create: true });
    const handle = await file.createSyncAccessHandle();
    const bytes = new Uint8Array(await blob.arrayBuffer());
    handle.truncate(0);
    handle.write(bytes, { at: 0 });
    handle.flush();
    handle.close();
    self.postMessage({ id, ok: true });
  } catch (error) {
    self.postMessage({ id, ok: false, error: String(error) });
  }
};`;

let worker: Worker | null = null;
let nextJob = 0;
const pending = new Map<number, (error?: string) => void>();

function writeWithWorker(parts: string[], blob: Blob): Promise<void> {
  if (!worker) {
    const url = URL.createObjectURL(
      new Blob([WORKER_SOURCE], { type: 'text/javascript' }),
    );
    worker = new Worker(url);
    worker.onmessage = (event: MessageEvent) => {
      const { id, ok, error } = event.data as {
        id: number;
        ok: boolean;
        error?: string;
      };
      pending.get(id)?.(ok ? undefined : error);
      pending.delete(id);
    };
  }
  const id = nextJob++;
  const target = worker;
  return new Promise((resolve, reject) => {
    pending.set(id, (error) => (error ? reject(new Error(error)) : resolve()));
    target.postMessage({ id, parts, blob });
  });
}

async function writeHandle(
  handle: FileSystemFileHandle,
  blob: Blob,
  parts: string[],
): Promise<void> {
  if ('createWritable' in handle) {
    const writable = await handle.createWritable();
    await writable.write(blob);
    await writable.close();
    return;
  }
  await writeWithWorker(parts, blob);
}

export async function writeOpfsFile(
  path: string,
  data: Blob | string,
): Promise<void> {
  const parts = split(path);
  const dir = await getDirectory(parts.slice(0, -1), true);
  if (!dir) throw new Error('Browser storage is not available');
  const handle = await dir.getFileHandle(parts[parts.length - 1], {
    create: true,
  });
  const blob = typeof data === 'string' ? new Blob([data]) : data;
  await writeHandle(handle, blob, parts);
}

export async function readOpfsFile(path: string): Promise<File | null> {
  const parts = split(path);
  const dir = await getDirectory(parts.slice(0, -1), false);
  if (!dir) return null;
  try {
    const handle = await dir.getFileHandle(parts[parts.length - 1]);
    return await handle.getFile();
  } catch {
    return null;
  }
}

/** Bytes a file takes; null when there is none (nothing of it is read). */
export const opfsFileSize = async (path: string): Promise<number | null> =>
  (await readOpfsFile(path))?.size ?? null;

export async function removeOpfsEntry(path: string): Promise<void> {
  const parts = split(path);
  const dir = await getDirectory(parts.slice(0, -1), false);
  if (!dir) return;
  try {
    await dir.removeEntry(parts[parts.length - 1], { recursive: true });
  } catch {
    // Already gone.
  }
}

export async function listOpfsDirectories(path: string): Promise<string[]> {
  const dir = await getDirectory(split(path), false);
  if (!dir) return [];
  const names: string[] = [];
  for await (const [name, handle] of dir.entries()) {
    if (handle.kind === 'directory') names.push(name);
  }
  return names;
}

/** Bytes this origin's storage takes; null when the browser doesn't say. */
export async function estimateStorageUsage(): Promise<number | null> {
  try {
    const estimate = await navigator.storage?.estimate?.();
    return estimate?.usage ?? null;
  } catch {
    return null;
  }
}

/** Asks the browser not to evict our storage under pressure. */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}
