/**
 * A stand-in for a folder of the origin's private file system, in memory:
 * files by name, each opened through a sync access handle that holds its
 * bytes. `files` shows what is on the "disk".
 */
export function scratchFolder(left: Record<string, Uint8Array> = {}) {
  const files = new Map<string, Uint8Array>(Object.entries(left));
  const open = new Set<string>();
  const folder = {
    kind: 'directory',
    name: 'scratch',
    async *keys() {
      yield* [...files.keys()];
    },
    async removeEntry(name: string) {
      if (!files.has(name)) throw new DOMException('Gone.', 'NotFoundError');
      if (open.has(name)) {
        throw new DOMException('Open.', 'NoModificationAllowedError');
      }
      files.delete(name);
    },
    async getFileHandle(name: string, options?: { create?: boolean }) {
      if (!files.has(name)) {
        if (!options?.create) throw new DOMException('No.', 'NotFoundError');
        files.set(name, new Uint8Array(0));
      }
      return {
        kind: 'file',
        name,
        async createSyncAccessHandle() {
          open.add(name);
          return {
            write(data: ArrayBufferView, { at }: { at: number }) {
              const bytes = new Uint8Array(
                data.buffer,
                data.byteOffset,
                data.byteLength,
              );
              const now = files.get(name) ?? new Uint8Array(0);
              const next = new Uint8Array(
                Math.max(now.length, at + bytes.length),
              );
              next.set(now);
              next.set(bytes, at);
              files.set(name, next);
              return bytes.length;
            },
            read(into: ArrayBufferView, { at }: { at: number }) {
              const now = files.get(name) ?? new Uint8Array(0);
              const part = now.subarray(at, at + into.byteLength);
              new Uint8Array(into.buffer, into.byteOffset).set(part);
              return part.length;
            },
            close() {
              open.delete(name);
            },
          };
        },
      };
    },
  };
  return {
    folder: folder as unknown as FileSystemDirectoryHandle,
    files,
  };
}
