import type { Machine } from '@photo/platform';

const GIB = 1024 ** 3;

/** What the browser tells of the device: the parts of `navigator` read here. */
export type BrowserDevice = {
  /** GiB of memory, rounded and capped by the browser (Chromium: at most 8). */
  deviceMemory?: number;
  storage?: {
    estimate?: () => Promise<StorageEstimate>;
    getDirectory?: () => Promise<FileSystemDirectoryHandle>;
  };
};

const SCRATCH = 'scratch';

/**
 * The device as the browser tells it: memory from `deviceMemory` (capped,
 * so the engine's budget stays modest), free disk as this origin's quota
 * less what it uses, and the scratch folder in the origin's private file
 * system.
 */
export function createWebMachine(
  device: () => BrowserDevice | undefined = () =>
    typeof navigator === 'undefined' ? undefined : navigator,
): Machine {
  return {
    async memory() {
      const gib = device()?.deviceMemory;
      return typeof gib === 'number' && gib > 0 ? Math.round(gib * GIB) : null;
    },
    async freeDisk() {
      try {
        const estimate = await device()?.storage?.estimate?.();
        if (estimate?.quota === undefined) return null;
        return Math.max(0, Math.floor(estimate.quota - (estimate.usage ?? 0)));
      } catch {
        return null;
      }
    },
    async scratch() {
      try {
        const root = await device()?.storage?.getDirectory?.();
        return (
          (await root?.getDirectoryHandle(SCRATCH, { create: true })) ?? null
        );
      } catch {
        // Private windows in some browsers refuse the file system.
        return null;
      }
    },
  };
}
