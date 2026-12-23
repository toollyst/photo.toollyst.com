/*
 * Worker only. The scratch: cached pixels written to the disk when they
 * pass the memory budget, and read back instead of computed again, as
 * Photoshop's scratch disk (high-bit-pipeline.md §3, the user 2026-10-24).
 * A cache, never a copy of the person's files: its folder is the app's own
 * (the platform's `Machine.scratch`, handed in by the editor), emptied when
 * the worker starts; a photo's files go when it closes or its pixels
 * change; and it never holds more than `room` bytes (the free disk less a
 * margin, the platform's `roomOnDisk`).
 *
 * The layout is raw: one file per picture, its bytes as the cache holds
 * them (RGBA, 8 bits a channel today, 32-bit floats once the cache keeps
 * GPU pictures), no header and no compression, written and read whole
 * through a sync access handle kept open while the file lives (the
 * fastest way a worker has to the disk).
 */

/** Pixels written out of memory: raw bytes, read back as they were. */
export interface Scratch {
  /** Writes `data`; its name, or null when there is no room (or the disk says no). */
  write(data: ArrayBufferView): Promise<string | null>;
  /** The bytes written under `name`. */
  read(name: string): Promise<ArrayBuffer>;
  /** `bytes` of them from byte `at`: a part read without the rest. */
  readPart(name: string, at: number, bytes: number): Promise<ArrayBuffer>;
  /** Removes a file; fine when it is gone. */
  remove(name: string): void;
  /** The bytes it may hold from now on. */
  setRoom(room: number): void;
  /** The bytes it may still take. */
  free(): number;
}

/** The scratch the worker opened, for work that spills past memory on its own (`stack/spilled.ts`). */
let current: Scratch | null = null;

/** Sets the worker's scratch (`cache.ts`'s `setScratch`). */
export function keepScratch(scratch: Scratch | null) {
  current = scratch;
}

/** The worker's scratch now; null before it is open, or without one. */
export const scratchNow = () => current;

/** A picture written to the scratch: its size, and its file's name once written (null when it could not be). */
export type Spill = {
  scratch: Scratch;
  width: number;
  height: number;
  name: Promise<string | null>;
};

/** The parts of the private file system's sync access handle used here. */
type SyncFile = {
  write(data: ArrayBufferView, options: { at: number }): number;
  read(into: ArrayBufferView, options: { at: number }): number;
  close(): void;
};

type Folder = FileSystemDirectoryHandle & {
  keys(): AsyncIterable<string>;
};

const viewOf = (data: ArrayBufferView) =>
  new Uint8Array(data.buffer, data.byteOffset, data.byteLength);

/**
 * The scratch in `folder`, emptied first: whatever an earlier run left (it
 * quit or crashed) is cache nobody can read any more. A file another
 * window still holds open stays.
 */
export async function openScratch(
  folder: FileSystemDirectoryHandle,
  room: number,
): Promise<Scratch> {
  const names: string[] = [];
  for await (const name of (folder as Folder).keys()) names.push(name);
  await Promise.all(
    names.map((name) =>
      folder.removeEntry(name, { recursive: true }).catch(() => undefined),
    ),
  );
  // Names of their own, so a file another window left is never read.
  const session = crypto.randomUUID().slice(0, 8);
  const files = new Map<string, { file: SyncFile; bytes: number }>();
  let used = 0;
  let next = 0;
  let limit = room;
  return {
    async write(data) {
      const bytes = data.byteLength;
      if (used + bytes > limit) return null;
      used += bytes;
      const name = `${session}-${++next}.raw`;
      let file: SyncFile | null = null;
      try {
        const handle = await folder.getFileHandle(name, { create: true });
        file = (await (
          handle as unknown as { createSyncAccessHandle(): Promise<SyncFile> }
        ).createSyncAccessHandle()) as SyncFile;
        if (file.write(viewOf(data), { at: 0 }) !== bytes) {
          throw new Error('The disk took only part of it.');
        }
        files.set(name, { file, bytes });
        return name;
      } catch {
        used -= bytes;
        file?.close();
        await folder.removeEntry(name).catch(() => undefined);
        return null;
      }
    },
    async read(name) {
      const kept = files.get(name);
      if (!kept) throw new Error('This picture is not on the scratch.');
      const buffer = new ArrayBuffer(kept.bytes);
      if (kept.file.read(new Uint8Array(buffer), { at: 0 }) !== kept.bytes) {
        throw new Error('The disk gave only part of it.');
      }
      return buffer;
    },
    async readPart(name, at, bytes) {
      const kept = files.get(name);
      if (!kept) throw new Error('This picture is not on the scratch.');
      if (at < 0 || at + bytes > kept.bytes) {
        throw new Error('That part is past the picture.');
      }
      const buffer = new ArrayBuffer(bytes);
      if (kept.file.read(new Uint8Array(buffer), { at }) !== bytes) {
        throw new Error('The disk gave only part of it.');
      }
      return buffer;
    },
    remove(name) {
      const kept = files.get(name);
      if (!kept) return;
      files.delete(name);
      used -= kept.bytes;
      kept.file.close();
      void folder.removeEntry(name).catch(() => undefined);
    },
    setRoom(next) {
      limit = next;
    },
    free() {
      return Math.max(0, limit - used);
    },
  };
}
