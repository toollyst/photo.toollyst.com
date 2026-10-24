/**
 * What the device has to work with: its memory and its free disk
 * (high-bit-pipeline.md §3, the user 2026-10-24: "Photoshop's way, 70 % of
 * RAM and the disk"). The render engine sizes its one memory budget from
 * `memory`, and writes cached pixels past it to `scratch`, never filling
 * more than `roomOnDisk(freeDisk)`. Whatever unpacks a file onto the disk
 * checks it against the same room.
 */
export interface Machine {
  /** Bytes of memory (RAM) this device has; null when it can't tell. */
  memory(): Promise<number | null>;
  /** Bytes free on the disk the app keeps its files on; null when it can't tell. */
  freeDisk(): Promise<number | null>;
  /**
   * A folder of the app's own for the render engine's scratch: cached
   * pixels, never the person's files. A handle a worker can be handed
   * (the origin's private file system); null where there is none.
   */
  scratch(): Promise<FileSystemDirectoryHandle | null>;
}

const GIB = 1024 ** 3;

/**
 * Bytes of `free` disk the app may fill: all of it but a margin the
 * system and other apps keep (4 GiB, or a tenth when that is more).
 * Nothing when the device can't tell.
 */
export function roomOnDisk(free: number | null): number {
  if (free === null || !Number.isFinite(free) || free <= 0) return 0;
  return Math.max(0, Math.floor(free - Math.max(4 * GIB, free / 10)));
}
