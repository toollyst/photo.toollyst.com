import type { Machine } from '@photo/platform';

import type { DesktopMachine } from './bridge';

const SCRATCH = 'scratch';

/**
 * The device as the app's main process tells it (the real RAM and free
 * disk), and the scratch folder in the window's private file system, which
 * Electron keeps in the app's data folder.
 */
export function createDesktopMachine(machine: () => DesktopMachine): Machine {
  return {
    memory: () => machine().memory(),
    freeDisk: () => machine().freeDisk(),
    async scratch() {
      try {
        if (typeof navigator === 'undefined') return null;
        const root = await navigator.storage?.getDirectory?.();
        return (
          (await root?.getDirectoryHandle(SCRATCH, { create: true })) ?? null
        );
      } catch {
        return null;
      }
    },
  };
}
