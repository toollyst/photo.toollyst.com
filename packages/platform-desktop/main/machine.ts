// The Node side of the device's memory and free disk: what the app's main
// process answers when the window asks (DesktopMachine).
import { statfs } from 'node:fs/promises';
import { totalmem } from 'node:os';

import type { DesktopMachine } from '../src/bridge';

/** The machine's RAM, and the free disk where `folder` (the app's data) is. */
export function createMachineInfo(folder: string): DesktopMachine {
  return {
    memory: async () => totalmem(),
    async freeDisk() {
      const disk = await statfs(folder);
      // Blocks an app (not only the system) may still fill.
      return disk.bavail * disk.bsize;
    },
  };
}
